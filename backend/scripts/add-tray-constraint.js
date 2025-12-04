const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'your_password',
  port: process.env.DB_PORT || 5432,
});

async function addTrayConstraint() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // 1. First, find and log any invalid tray numbers
    const invalidTrays = await client.query(`
      SELECT tray_number, COUNT(*) as count 
      FROM tray_data 
      WHERE 
        tray_number <= 0 OR 
        tray_number > 10000 OR
        (tray_number & 0x80000000) != 0 OR  -- MSB is set (standard sentinel pattern)
        (tray_number >= 2147482648 AND tray_number <= 2147484648)  -- Near standard sentinels
      GROUP BY tray_number
      ORDER BY count DESC;
    `);
    
    if (invalidTrays.rows.length > 0) {
      console.log('⚠️  Found invalid tray numbers:');
      invalidTrays.rows.forEach(row => {
        console.log(`   - Tray ${row.tray_number}: ${row.count} records`);
      });
      
      // 2. Archive invalid records (optional)
      await client.query(`
        CREATE TABLE IF NOT EXISTS invalid_tray_data_archive AS
        SELECT * FROM tray_data
        WHERE tray_number <= 0 OR tray_number > 1000;
      `);
      
      // 3. Delete invalid records
      const deleteResult = await client.query(`
        DELETE FROM tray_data
        WHERE 
          tray_number <= 0 OR 
          tray_number > 10000 OR
          (tray_number & 0x80000000) != 0 OR  -- MSB is set
          (tray_number >= 2147482648 AND tray_number <= 2147484648)  -- Near sentinels
      `);
      
      console.log(`✅ Cleaned up ${deleteResult.rowCount} invalid tray records`);
    } else {
      console.log('✅ No invalid tray numbers found');
    }
    
    // 4. Add or update the constraint to prevent future invalid tray numbers
    await client.query(`
      ALTER TABLE tray_data 
      DROP CONSTRAINT IF EXISTS valid_tray_number;
      
      ALTER TABLE tray_data 
      ADD CONSTRAINT valid_tray_number 
      CHECK (
        tray_number > 0 AND 
        tray_number <= 200 AND  -- Maximum 200 trays
        (tray_number & 0x80000000) = 0 AND  -- MSB must not be set
        NOT (tray_number >= 2147482648 AND tray_number <= 2147484648)  -- Not near sentinels
      );
    `);
    
    console.log('✅ Added/updated tray number validation constraint');
    
    // 5. Drop existing constraint if it exists
    await client.query(`
      ALTER TABLE tray_data 
      DROP CONSTRAINT IF EXISTS tray_number_check;
    `);
    
    // 5. Add new constraint
    await client.query(`
      ALTER TABLE tray_data 
      ADD CONSTRAINT tray_number_check 
      CHECK (tray_number > 0 AND tray_number <= 1000);
    `);
    
    await client.query('COMMIT');
    console.log('✅ Successfully added tray number constraint (1-1000)');
  } catch (error) {
    console.error('❌ Error adding constraint:', error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

addTrayConstraint();
