/**
 * Seed Error History Script
 * 
 * This script populates the error_history table with sample error data
 * for testing the View Error Details feature.
 * 
 * Usage: node scripts/seedErrorHistory.js
 */

require('dotenv').config();
const { Pool } = require('pg');

// Valid error codes from ERROR_CODE_DATABASE that will be properly recognized
const SAMPLE_ERROR_CODES = [
    // Custom errors (always recognized)
    'CONN',       // Connection Error
    'MACH',       // Machine Communication Error  
    'ERR',        // Unspecified Error
    'TIMEOUT',    // Request Timeout

    // C2000 Firmware errors (4-digit format)
    '0001',       // Access denied
    '0021',       // Hardware error
    '0022',       // Slot does not exist  
    '0040',       // Protocol time out
    '0041',       // Reception problems
    '0043',       // Incorrect checksum
    '0044',       // Unknown command
    '0045',       // Wrong parameter for command

    // Machine Messages (4-digit format)
    '1015',       // Tray out of position
    '1704',       // Tray table full, no vacancy
    '1802',       // Tray number already exists
    '1808',       // No suitable location found
    '1816',       // Load per tray exceeded
    '1903',       // Extractor motor is overheated
    '1904',       // Incorrect lift position
    '1913',       // Tray already positioned in opening
    '1918',       // No tray on this shelf
    '2105',       // Program error
    '2124',       // CAN-bus status: PASSIVE
    '2128',       // Power failure
    '2129',       // Ready for operation

    // TCP responses
    'NAK',        // Negative Acknowledgement
    'BEL',        // Carrier Not Available
];

// Create database pool
const pool = new Pool({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'machine_monitoring',
    password: process.env.DB_PASSWORD || 'postgres',
    port: process.env.DB_PORT || 5432,
});

// Helper to get random item from array
function randomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

// Helper to get random duration in seconds (1 minute to 2 hours)
function randomDuration() {
    return Math.floor(Math.random() * 7200) + 60; // 60 to 7260 seconds
}

// Helper to get random date within a range
function randomDate(startDays, endDays) {
    const now = new Date();
    const start = new Date(now.getTime() - startDays * 24 * 60 * 60 * 1000);
    const end = new Date(now.getTime() - endDays * 24 * 60 * 60 * 1000);
    const randomTime = start.getTime() + Math.random() * (end.getTime() - start.getTime());
    return new Date(randomTime);
}

async function seedErrorHistory() {
    console.log('🌱 Starting Error History Seed Script...\n');

    try {
        // First, ensure the error_history table exists
        console.log('📋 Checking error_history table...');
        const tableCheck = await pool.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'error_history'
      );
    `);

        if (!tableCheck.rows[0].exists) {
            console.log('⚠️  error_history table does not exist! Creating it...');
            await pool.query(`
        CREATE TABLE IF NOT EXISTS error_history (
          id SERIAL PRIMARY KEY,
          machine_id VARCHAR(50) NOT NULL,
          error_code VARCHAR(10) NOT NULL,
          error_start TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          error_end TIMESTAMP WITH TIME ZONE,
          duration_seconds INTEGER,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE INDEX IF NOT EXISTS idx_error_history_machine_id ON error_history(machine_id);
        CREATE INDEX IF NOT EXISTS idx_error_history_error_code ON error_history(error_code);
        CREATE INDEX IF NOT EXISTS idx_error_history_start ON error_history(error_start);
      `);
            console.log('✅ error_history table created!\n');
        } else {
            console.log('✅ error_history table exists!\n');
        }

        // Get all machines from machine_status table
        console.log('🔍 Fetching all machines...');
        const machinesResult = await pool.query('SELECT machine_id FROM machine_status');
        const machines = machinesResult.rows;

        if (machines.length === 0) {
            console.log('⚠️  No machines found in database!');
            console.log('   Please ensure machines are registered before running this script.');
            process.exit(1);
        }

        console.log(`📊 Found ${machines.length} machine(s):\n`);
        machines.forEach(m => console.log(`   - ${m.machine_id}`));
        console.log('');

        // Clear existing error history (optional - comment out to preserve existing data)
        console.log('🧹 Clearing existing error history...');
        await pool.query('DELETE FROM error_history');
        console.log('✅ Existing error history cleared!\n');

        // Seed error history for each machine
        let totalErrors = 0;

        for (const machine of machines) {
            const machineId = machine.machine_id;
            console.log(`\n🔧 Seeding errors for machine: ${machineId}`);

            // Generate 5-15 historical errors per machine
            const errorCount = Math.floor(Math.random() * 11) + 5;

            for (let i = 0; i < errorCount; i++) {
                const errorCode = randomItem(SAMPLE_ERROR_CODES);
                const errorStart = randomDate(30, 0); // Within last 30 days
                const duration = randomDuration();
                const errorEnd = new Date(errorStart.getTime() + duration * 1000);

                await pool.query(`
          INSERT INTO error_history (machine_id, error_code, error_start, error_end, duration_seconds)
          VALUES ($1, $2, $3, $4, $5)
        `, [machineId, errorCode, errorStart, errorEnd, duration]);

                totalErrors++;
                process.stdout.write(`   ✓ Error ${i + 1}/${errorCount}: ${errorCode} (${Math.floor(duration / 60)} min)\n`);
            }

            // Add 1-3 errors for today specifically
            const todayErrorCount = Math.floor(Math.random() * 3) + 1;
            console.log(`   📅 Adding ${todayErrorCount} error(s) for today...`);

            for (let i = 0; i < todayErrorCount; i++) {
                const errorCode = randomItem(SAMPLE_ERROR_CODES);
                const now = new Date();
                const hoursAgo = Math.floor(Math.random() * 12); // Within last 12 hours
                const errorStart = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000);
                const duration = randomDuration();
                const errorEnd = new Date(errorStart.getTime() + duration * 1000);

                // Only set error_end if the calculated end is before now
                const isResolved = errorEnd < now;

                await pool.query(`
          INSERT INTO error_history (machine_id, error_code, error_start, error_end, duration_seconds)
          VALUES ($1, $2, $3, $4, $5)
        `, [
                    machineId,
                    errorCode,
                    errorStart,
                    isResolved ? errorEnd : null,
                    isResolved ? duration : null
                ]);

                totalErrors++;
                process.stdout.write(`   ✓ Today Error ${i + 1}/${todayErrorCount}: ${errorCode} ${isResolved ? '(resolved)' : '(ACTIVE)'}\n`);
            }
        }

        console.log(`\n${'='.repeat(50)}`);
        console.log(`✅ Successfully seeded ${totalErrors} errors across ${machines.length} machine(s)!`);
        console.log(`${'='.repeat(50)}\n`);

        // Show summary
        console.log('📊 Error History Summary:');
        const summaryResult = await pool.query(`
      SELECT 
        machine_id,
        COUNT(*) as total_errors,
        COUNT(CASE WHEN error_end IS NULL THEN 1 END) as active_errors,
        COUNT(CASE WHEN error_start >= CURRENT_DATE THEN 1 END) as errors_today
      FROM error_history
      GROUP BY machine_id
      ORDER BY machine_id
    `);

        console.log('\n   Machine ID          | Total | Active | Today');
        console.log('   ' + '-'.repeat(50));
        for (const row of summaryResult.rows) {
            console.log(`   ${row.machine_id.padEnd(20)} | ${String(row.total_errors).padEnd(5)} | ${String(row.active_errors).padEnd(6)} | ${row.errors_today}`);
        }

        console.log('\n🎉 Error history seeding complete! You can now test the View Error Details feature.\n');

    } catch (error) {
        console.error('\n❌ Error seeding error history:', error.message);
        console.error(error.stack);
        process.exit(1);
    } finally {
        await pool.end();
    }
}

// Run the script
seedErrorHistory();
