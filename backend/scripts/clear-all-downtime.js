/**
 * Clear ALL downtime data from the system
 * This will:
 * 1. Reset total_downtime_seconds to 0 for all machines
 * 2. Close all open ERROR sessions
 * 3. Delete all ERROR session history (optional)
 * 4. Preserve RUNNING session history
 */

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432
});

async function clearAllDowntime() {
  try {
    console.log('\n=== Clearing All Downtime Data ===\n');
    
    // Step 1: Get current downtime values before clearing
    const beforeQuery = `
      SELECT 
        machine_id,
        status,
        total_downtime_seconds,
        errors_count
      FROM machine_status
      WHERE total_downtime_seconds > 0
      ORDER BY machine_id;
    `;
    
    const beforeResult = await pool.query(beforeQuery);
    
    if (beforeResult.rows.length > 0) {
      console.log('Current downtime values:\n');
      beforeResult.rows.forEach(row => {
        const hours = Math.floor(row.total_downtime_seconds / 3600);
        const minutes = Math.floor((row.total_downtime_seconds % 3600) / 60);
        console.log(`  ${row.machine_id} (${row.status}): ${hours}h ${minutes}m (${row.errors_count} errors)`);
      });
      console.log('');
    } else {
      console.log('✓ No downtime data found\n');
    }
    
    // Step 2: Close all open ERROR sessions
    console.log('Closing all open ERROR sessions...');
    const closeSessionsQuery = `
      UPDATE session_history
      SET 
        session_end = CURRENT_TIMESTAMP,
        duration_seconds = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - session_start))
      WHERE session_end IS NULL
        AND state = 'ERROR'
      RETURNING machine_id, state, duration_seconds;
    `;
    
    const closedSessions = await pool.query(closeSessionsQuery);
    console.log(`✓ Closed ${closedSessions.rows.length} open ERROR session(s)\n`);
    
    // Step 3: Reset total_downtime_seconds and errors_count
    console.log('Resetting downtime counters...');
    const resetQuery = `
      UPDATE machine_status
      SET 
        total_downtime_seconds = 0,
        errors_count = 0
      WHERE total_downtime_seconds > 0 OR errors_count > 0
      RETURNING machine_id, status;
    `;
    
    const resetResult = await pool.query(resetQuery);
    console.log(`✓ Reset downtime for ${resetResult.rows.length} machine(s)\n`);
    
    // Step 4: Delete all ERROR session history (OPTIONAL - uncomment if needed)
    console.log('Deleting ERROR session history...');
    const deleteSessionsQuery = `
      DELETE FROM session_history
      WHERE state = 'ERROR'
      RETURNING machine_id;
    `;
    
    const deletedSessions = await pool.query(deleteSessionsQuery);
    console.log(`✓ Deleted ${deletedSessions.rows.length} ERROR session record(s)\n`);
    
    // Step 5: Verify cleanup
    const verifyQuery = `
      SELECT 
        machine_id,
        status,
        total_downtime_seconds,
        errors_count,
        total_uptime_seconds,
        operations_count
      FROM machine_status
      ORDER BY machine_id;
    `;
    
    const verifyResult = await pool.query(verifyQuery);
    
    console.log('=== Final State ===\n');
    verifyResult.rows.forEach(row => {
      const uptimeHours = Math.floor(row.total_uptime_seconds / 3600);
      const uptimeMinutes = Math.floor((row.total_uptime_seconds % 3600) / 60);
      console.log(`${row.machine_id} (${row.status}):`);
      console.log(`  Uptime: ${uptimeHours}h ${uptimeMinutes}m (${row.operations_count} operations)`);
      console.log(`  Downtime: ${row.total_downtime_seconds}s (${row.errors_count} errors)`);
    });
    
    console.log('\n✓ All downtime data cleared successfully!');
    console.log('  - Uptime and operation counts preserved');
    console.log('  - RUNNING session history preserved');
    console.log('  - ERROR session history deleted\n');
    
    await pool.end();
  } catch (error) {
    console.error('Error:', error);
    await pool.end();
    process.exit(1);
  }
}

clearAllDowntime();
