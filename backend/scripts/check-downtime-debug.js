const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432
});

async function checkDowntimeDebug() {
  try {
    const query = `
      SELECT 
        machine_id,
        status,
        last_known_status,
        last_status_change,
        total_downtime_seconds,
        CASE 
          WHEN status = 'ERROR' AND last_status_change IS NOT NULL THEN 
            GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_status_change)))
          ELSE 0
        END as current_downtime_seconds,
        EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_status_change)) as seconds_since_status_change
      FROM machine_status
      WHERE machine_id LIKE '%Shuttle%'
      ORDER BY machine_id;
    `;
    
    const result = await pool.query(query);
    
    console.log('\n=== DOWNTIME DEBUG ===\n');
    result.rows.forEach(row => {
      console.log(`Machine: ${row.machine_id}`);
      console.log(`  Status: ${row.status}`);
      console.log(`  Last Known Status: ${row.last_known_status}`);
      console.log(`  Last Status Change: ${row.last_status_change}`);
      console.log(`  Seconds Since Change: ${Math.floor(row.seconds_since_status_change || 0)}s`);
      console.log(`  Total Downtime: ${row.total_downtime_seconds}s (${Math.floor(row.total_downtime_seconds / 3600)}h ${Math.floor((row.total_downtime_seconds % 3600) / 60)}m)`);
      console.log(`  Current Downtime: ${row.current_downtime_seconds}s`);
      console.log(`  TOTAL SHOWN: ${row.total_downtime_seconds + row.current_downtime_seconds}s\n`);
    });
    
    await pool.end();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkDowntimeDebug();
