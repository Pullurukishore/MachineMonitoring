require('dotenv').config();
const { Pool } = require('pg');
const readline = require('readline');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise(resolve => rl.question(query, resolve));
}

async function renameMachine() {
  try {
    console.log('\n🔄 Machine Rename Utility');
    console.log('═══════════════════════════════════════════════════════\n');
    
    // Get all machines
    const machinesResult = await pool.query(
      'SELECT machine_id, machine_type, ip, serial_no FROM machine_status ORDER BY machine_id'
    );
    
    if (machinesResult.rows.length === 0) {
      console.log('❌ No machines found in database');
      rl.close();
      await pool.end();
      return;
    }
    
    console.log('📋 Current Machines:\n');
    machinesResult.rows.forEach((machine, index) => {
      console.log(`  ${index + 1}. ${machine.machine_id}`);
      console.log(`     Type: ${machine.machine_type} | IP: ${machine.ip} | Serial: ${machine.serial_no || 'N/A'}`);
      console.log('');
    });
    
    // Get old machine name
    const oldName = await question('Enter the CURRENT machine name (exact match): ');
    
    // Verify machine exists
    const checkResult = await pool.query(
      'SELECT machine_id FROM machine_status WHERE machine_id = $1',
      [oldName]
    );
    
    if (checkResult.rows.length === 0) {
      console.log(`\n❌ Machine "${oldName}" not found`);
      rl.close();
      await pool.end();
      return;
    }
    
    // Get new machine name
    const newName = await question('Enter the NEW machine name: ');
    
    // Check if new name already exists
    const duplicateCheck = await pool.query(
      'SELECT machine_id FROM machine_status WHERE machine_id = $1',
      [newName]
    );
    
    if (duplicateCheck.rows.length > 0) {
      console.log(`\n❌ Machine "${newName}" already exists`);
      rl.close();
      await pool.end();
      return;
    }
    
    // Confirm
    console.log(`\n⚠️  You are about to rename:`);
    console.log(`   FROM: "${oldName}"`);
    console.log(`   TO:   "${newName}"`);
    console.log(`\n   This will update ALL historical data including:`);
    console.log(`   - Machine status`);
    console.log(`   - Session history (uptime/downtime)`);
    console.log(`   - Tray data`);
    console.log(`   - Tray visit records\n`);
    
    const confirm = await question('Are you sure? (yes/no): ');
    
    if (confirm.toLowerCase() !== 'yes') {
      console.log('\n❌ Rename cancelled');
      rl.close();
      await pool.end();
      return;
    }
    
    console.log('\n🔄 Renaming machine...\n');
    
    // Start transaction
    await pool.query('BEGIN');
    
    try {
      // Update machine_status
      const statusResult = await pool.query(
        'UPDATE machine_status SET machine_id = $1 WHERE machine_id = $2 RETURNING *',
        [newName, oldName]
      );
      console.log(`✅ Updated machine_status (1 record)`);
      
      // Update session_history
      const sessionResult = await pool.query(
        'UPDATE session_history SET machine_id = $1 WHERE machine_id = $2',
        [newName, oldName]
      );
      console.log(`✅ Updated session_history (${sessionResult.rowCount} records)`);
      
      // Update tray_data
      const trayDataResult = await pool.query(
        'UPDATE tray_data SET machine_id = $1 WHERE machine_id = $2',
        [newName, oldName]
      );
      console.log(`✅ Updated tray_data (${trayDataResult.rowCount} records)`);
      
      // Update tray_visits
      const trayVisitsResult = await pool.query(
        'UPDATE tray_visits SET machine_id = $1 WHERE machine_id = $2',
        [newName, oldName]
      );
      console.log(`✅ Updated tray_visits (${trayVisitsResult.rowCount} records)`);
      
      // Commit transaction
      await pool.query('COMMIT');
      
      console.log('\n🎉 Machine renamed successfully!');
      console.log(`\n⚠️  IMPORTANT: Update the machine name in your code:`);
      console.log(`   File: backend/polling/poller.js`);
      console.log(`   Change: { id: '${oldName}', ... }`);
      console.log(`   To:     { id: '${newName}', ... }\n`);
      
    } catch (error) {
      // Rollback on error
      await pool.query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('\n❌ Error renaming machine:', error.message);
  } finally {
    rl.close();
    await pool.end();
  }
}

// Run the script
renameMachine();
