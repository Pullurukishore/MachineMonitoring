/**
 * Reset Downtime Script
 * 
 * This script resets incorrect downtime values that accumulated due to the bug
 * where server offline time was incorrectly counted as machine downtime.
 * 
 * Usage: node scripts/reset-downtime.js
 */

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

async function resetDowntime() {
  try {
    console.log('🔧 Starting downtime reset...\n');
    
    // Step 1: Show current state
    console.log('📊 Current downtime values:');
    const currentQuery = `
      SELECT 
        machine_id,
        status,
        total_downtime_seconds,
        last_downtime_start,
        CASE 
          WHEN last_downtime_start IS NOT NULL THEN 
            EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start))
          ELSE 0
        END as stale_duration_seconds
      FROM machine_status
      WHERE is_active = true
      ORDER BY machine_id;
    `;
    
    const currentResult = await pool.query(currentQuery);
    currentResult.rows.forEach(row => {
      const totalHours = Math.floor(row.total_downtime_seconds / 3600);
      const totalMinutes = Math.floor((row.total_downtime_seconds % 3600) / 60);
      const staleHours = Math.floor(row.stale_duration_seconds / 3600);
      const staleMinutes = Math.floor((row.stale_duration_seconds % 3600) / 60);
      
      console.log(`  ${row.machine_id}:`);
      console.log(`    Status: ${row.status}`);
      console.log(`    Total Downtime: ${totalHours}h ${totalMinutes}m`);
      if (row.last_downtime_start) {
        console.log(`    ⚠️  Stale tracking active: ${staleHours}h ${staleMinutes}m`);
      }
    });
    
    // Step 2: Clear stale downtime tracking
    console.log('\n🧹 Clearing stale downtime tracking...');
    const cleanupQuery = `
      UPDATE machine_status
      SET 
        last_downtime_start = NULL
      WHERE last_downtime_start IS NOT NULL
      RETURNING machine_id;
    `;
    
    const cleanupResult = await pool.query(cleanupQuery);
    console.log(`✅ Cleared stale tracking for ${cleanupResult.rows.length} machine(s)`);
    
    // Step 3: Option to reset total downtime (use with caution!)
    console.log('\n⚠️  OPTIONAL: Reset total downtime to zero');
    console.log('To reset all accumulated downtime, uncomment the code below and run again.\n');
    
    // UNCOMMENT TO RESET TOTAL DOWNTIME:
    /*
    const resetQuery = `
      UPDATE machine_status
      SET total_downtime_seconds = 0
      WHERE is_active = true
      RETURNING machine_id;
    `;
    const resetResult = await pool.query(resetQuery);
    console.log(`✅ Reset total downtime for ${resetResult.rows.length} machine(s)`);
    */
    
    // Step 4: Show final state
    console.log('\n📊 Final state:');
    const finalResult = await pool.query(currentQuery);
    finalResult.rows.forEach(row => {
      const totalHours = Math.floor(row.total_downtime_seconds / 3600);
      const totalMinutes = Math.floor((row.total_downtime_seconds % 3600) / 60);
      
      console.log(`  ${row.machine_id}:`);
      console.log(`    Status: ${row.status}`);
      console.log(`    Total Downtime: ${totalHours}h ${totalMinutes}m`);
      console.log(`    Stale Tracking: ${row.last_downtime_start ? '⚠️  ACTIVE' : '✅ Clear'}`);
    });
    
    console.log('\n✅ Downtime reset complete!');
    console.log('\n💡 Note: The fix is now in place. Future server restarts will not');
    console.log('   accumulate false downtime during offline periods.\n');
    
  } catch (error) {
    console.error('❌ Error resetting downtime:', error);
    throw error;
  } finally {
    await pool.end();
  }
}

// Run the script
resetDowntime().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
