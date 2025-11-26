/**
 * Cleanup Inactive Machines
 * 
 * Removes machines from database that haven't been updated in X hours
 * Use this when you remove machines from your configuration
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

async function cleanupInactiveMachines(hoursThreshold = 24) {
  const client = await pool.connect();
  
  try {
    console.log(`🧹 Cleaning up machines inactive for more than ${hoursThreshold} hours...\n`);
    
    // First, show which machines will be removed
    const checkQuery = `
      SELECT 
        machine_id,
        machine_type,
        ip,
        status,
        last_updated,
        EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_updated)) / 3600 as hours_since_update
      FROM machine_status
      WHERE last_updated < CURRENT_TIMESTAMP - INTERVAL '${hoursThreshold} hours'
      ORDER BY last_updated DESC
    `;
    
    const checkResult = await client.query(checkQuery);
    
    if (checkResult.rows.length === 0) {
      console.log('✅ No inactive machines found. All machines are up to date!\n');
      return;
    }
    
    console.log(`Found ${checkResult.rows.length} inactive machines:\n`);
    
    for (const machine of checkResult.rows) {
      const hoursAgo = Math.round(machine.hours_since_update);
      console.log(`  📍 ${machine.machine_id}`);
      console.log(`     Type: ${machine.machine_type}`);
      console.log(`     IP: ${machine.ip}`);
      console.log(`     Status: ${machine.status}`);
      console.log(`     Last Updated: ${machine.last_updated}`);
      console.log(`     Inactive for: ${hoursAgo} hours\n`);
    }
    
    // Ask for confirmation (in production, you might want to auto-delete)
    console.log('⚠️  These machines will be permanently deleted from the database.');
    console.log('    Their historical data will be lost.\n');
    
    // For now, just delete them (you can add confirmation logic if needed)
    const deleteQuery = `
      DELETE FROM machine_status
      WHERE last_updated < CURRENT_TIMESTAMP - INTERVAL '${hoursThreshold} hours'
      RETURNING machine_id
    `;
    
    const deleteResult = await client.query(deleteQuery);
    
    console.log(`✅ Deleted ${deleteResult.rows.length} inactive machines:\n`);
    deleteResult.rows.forEach(row => {
      console.log(`   - ${row.machine_id}`);
    });
    
    console.log('\n✨ Cleanup complete!\n');
    
  } catch (error) {
    console.error('❌ Error during cleanup:', error);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

// Get hours threshold from command line argument (default: 24 hours)
const hoursArg = process.argv[2];
const hours = hoursArg ? parseInt(hoursArg) : 24;

if (isNaN(hours) || hours < 1) {
  console.error('Usage: node cleanup-inactive-machines.js [hours]');
  console.error('Example: node cleanup-inactive-machines.js 48');
  process.exit(1);
}

console.log(`\n🔍 Threshold: Remove machines inactive for ${hours}+ hours\n`);

cleanupInactiveMachines(hours)
  .then(() => process.exit(0))
  .catch(error => {
    console.error('Failed:', error);
    process.exit(1);
  });
