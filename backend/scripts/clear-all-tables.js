require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

async function clearAllTables() {
  try {
    console.log('🔄 Clearing ALL tables in database...');
    
    // Disable foreign key constraints temporarily
    await pool.query('SET session_replication_role = replica;');
    
    // Get all table names
    const result = await pool.query(`
      SELECT tablename 
      FROM pg_tables 
      WHERE schemaname = 'public'
    `);
    
    const tables = result.rows.map(row => row.tablename);
    console.log(`Found ${tables.length} tables:`, tables);
    
    // Drop all tables with CASCADE to handle dependencies
    for (const table of tables) {
      await pool.query(`DROP TABLE IF EXISTS "${table}" CASCADE;`);
      console.log(`✅ Dropped table: ${table}`);
    }
    
    // Re-enable foreign key constraints
    await pool.query('SET session_replication_role = DEFAULT;');
    
    console.log('🎉 ALL tables cleared successfully!');
    console.log('ℹ️  Database is now empty. Run npm run db:reset to recreate application tables.');
    
  } catch (error) {
    console.error('❌ Error clearing tables:', error);
  } finally {
    await pool.end();
  }
}

clearAllTables();
