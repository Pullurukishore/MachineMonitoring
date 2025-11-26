/**
 * Close open ERROR/RUNNING sessions for machines that are currently UNREACHABLE
 * This fixes the issue where downtime was accumulating for UNREACHABLE machines
 * due to unclosed ERROR sessions.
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

async function closeUnreachableSessions() {
  try {
    console.log('\n=== Closing Open Sessions for UNREACHABLE Machines ===\n');
    
    // Find machines that are UNREACHABLE but have open sessions
    const findQuery = `
      SELECT DISTINCT 
        sh.machine_id,
        sh.state as session_state,
        sh.session_start,
        ms.status as current_status,
        EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - sh.session_start)) as session_duration
      FROM session_history sh
      JOIN machine_status ms ON sh.machine_id = ms.machine_id
      WHERE sh.session_end IS NULL
        AND sh.state IN ('RUNNING', 'ERROR')
        AND ms.status = 'UNREACHABLE'
      ORDER BY sh.machine_id;
    `;
    
    const findResult = await pool.query(findQuery);
    
    if (findResult.rows.length === 0) {
      console.log('✓ No open sessions found for UNREACHABLE machines');
      await pool.end();
      return;
    }
    
    console.log(`Found ${findResult.rows.length} open session(s) for UNREACHABLE machines:\n`);
    findResult.rows.forEach(row => {
      const hours = Math.floor(row.session_duration / 3600);
      const minutes = Math.floor((row.session_duration % 3600) / 60);
      console.log(`  - ${row.machine_id}`);
      console.log(`    Session State: ${row.session_state}`);
      console.log(`    Current Status: ${row.current_status}`);
      console.log(`    Session Started: ${row.session_start}`);
      console.log(`    Duration: ${hours}h ${minutes}m`);
      console.log('');
    });
    
    // Close these sessions
    const closeQuery = `
      UPDATE session_history sh
      SET 
        session_end = CURRENT_TIMESTAMP,
        duration_seconds = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - session_start))
      FROM machine_status ms
      WHERE sh.machine_id = ms.machine_id
        AND sh.session_end IS NULL
        AND sh.state IN ('RUNNING', 'ERROR')
        AND ms.status = 'UNREACHABLE'
      RETURNING sh.machine_id, sh.state, sh.duration_seconds;
    `;
    
    const closeResult = await pool.query(closeQuery);
    
    console.log(`\n✓ Closed ${closeResult.rows.length} session(s):\n`);
    closeResult.rows.forEach(row => {
      const hours = Math.floor(row.duration_seconds / 3600);
      const minutes = Math.floor((row.duration_seconds % 3600) / 60);
      console.log(`  - ${row.machine_id}: ${row.state} session (${hours}h ${minutes}m)`);
    });
    
    console.log('\n✓ Done! UNREACHABLE machines will no longer show increasing downtime.');
    console.log('  Historical downtime from actual ERROR sessions is preserved.\n');
    
    await pool.end();
  } catch (error) {
    console.error('Error:', error);
    await pool.end();
    process.exit(1);
  }
}

closeUnreachableSessions();
