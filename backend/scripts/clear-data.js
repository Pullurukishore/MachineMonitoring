require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

async function clearData() {
  try {
    console.log('🗑️  Clearing all machine data...');
    
    // Delete all rows from the table (keeps the schema)
    const result = await pool.query('DELETE FROM machine_status;');
    console.log(`✅ Deleted ${result.rowCount} machine records`);
    
    // Reset the sequence for the id column
    await pool.query('ALTER SEQUENCE machine_status_id_seq RESTART WITH 1;');
    console.log('✅ Reset ID sequence');
    
    console.log('🎉 Data cleared successfully!');
    console.log('ℹ️  Table schema is intact. Restart the backend to repopulate with fresh data.');
    
  } catch (error) {
    console.error('❌ Error clearing data:', error);
  } finally {
    await pool.end();
  }
}

clearData();
