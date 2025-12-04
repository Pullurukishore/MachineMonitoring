#!/usr/bin/env node

/**
 * One-Time Tray Inventory Script - OPTIMIZED FOR YOUR PROJECT
 * Uses your existing C3000HTTPClient infrastructure
 * Run once to get complete tray details for all C3000 machines
 * Results stored permanently in database
 */

require('dotenv').config();
const { Pool } = require('pg');
const C3000HTTPClient = require('../clients/C3000HTTPClient');
const { logger } = require('../db/database');

// Database connection
const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

// C3000 Machines (from your polling service)
const C3000_MACHINES = [
  { id: 'Store Shuttle XP 004', ip: '192.168.82.77', port: 80 },
  { id: 'Store Shuttle XP 005', ip: '192.168.82.79', port: 80 },
  { id: 'Store Shuttle XP 006', ip: '192.168.82.81', port: 80 },
  { id: 'TRD Shuttle XP 001', ip: '192.168.82.85', port: 80 },
  { id: 'AFM Shuttle XP 007', ip: '192.168.82.83', port: 80 }
];

class OptimizedTrayInventoryScanner {
  constructor() {
    this.delayBetweenCommands = 500; // 500ms delay (protocol requirement)
    this.timeout = 5000; // 5 second timeout
  }

  /**
   * Scan all trays for a specific machine using your existing C3000HTTPClient
   */
  async scanMachineTrays(machine) {
    console.log(`\n🔍 Scanning ${machine.id} at ${machine.ip}...`);
    const startTime = Date.now();
    
    try {
      // Use your existing C3000HTTPClient
      const client = new C3000HTTPClient(machine.ip, machine.port);
      
      // Test connection first
      const isReachable = await client.testConnection();
      if (!isReachable) {
        console.log(`❌ ${machine.id} - Machine unreachable`);
        return { machineId: machine.id, success: false, error: 'Unreachable' };
      }

      // Get total tray capacity using direct command approach
      console.log(`📊 ${machine.id} - Getting machine capacity...`);
      const totalTrays = await this.getTotalTrayCapacity(client);
      
      console.log(`📊 ${machine.id} - Total trays: ${totalTrays}`);

      // Scan all trays sequentially with gap detection and auto-extension
      const results = [];
      let actualTotalTrays = totalTrays;
      let missingTrays = [];
      
      // First pass: scan reported capacity (1 to totalTrays) and track missing trays
      for (let trayNumber = 1; trayNumber <= totalTrays; trayNumber++) {
        const trayInfo = await this.getTrayInfoOptimized(client, trayNumber);
        
        if (trayInfo) {
          results.push(trayInfo);
          await this.storeTrayInfo(machine.id, trayInfo);
        } else {
          missingTrays.push(trayNumber);
          console.log(`   ⚠️  Tray ${trayNumber} missing during initial scan`);
        }
        
        // Progress indicator
        if (trayNumber % 10 === 0) {
          const progress = Math.round((trayNumber / totalTrays) * 100);
          console.log(`   📈 Progress: ${trayNumber}/${totalTrays} (${progress}%)`);
        }
        
        // Safety delay (protocol requirement)
        await this.delay(this.delayBetweenCommands);
      }
      
      // Second pass: check for displaced trays beyond reported capacity
      if (missingTrays.length > 0) {
        console.log(`🔍 Found ${missingTrays.length} missing trays: [${missingTrays.join(', ')}]`);
        console.log(`🔍 Checking for displaced trays beyond reported capacity ${totalTrays}...`);
        
        let extensionAttempts = 0;
        const maxExtensionAttempts = missingTrays.length + 5; // Check up to missing count + 5 extra
        
        for (let trayNumber = totalTrays + 1; extensionAttempts < maxExtensionAttempts; trayNumber++) {
          const trayInfo = await this.getTrayInfoOptimized(client, trayNumber);
          
          if (trayInfo) {
            // Found a displaced tray!
            results.push(trayInfo);
            await this.storeTrayInfo(machine.id, trayInfo);
            actualTotalTrays = trayNumber;
            
            console.log(`   ✅ Found displaced tray ${trayNumber} (replacing missing tray)`);
            extensionAttempts = 0; // Reset counter on success
            
            // Stop if we've found enough trays to replace all missing ones
            if (results.length >= totalTrays) {
              console.log(`🎉 Found all expected trays (${results.length}/${totalTrays})`);
              break;
            }
          } else {
            extensionAttempts++;
            if (extensionAttempts <= 3) {
              console.log(`   ⚠️  Tray ${trayNumber} not found (attempt ${extensionAttempts}/3)`);
            }
          }
          
          // Safety delay (protocol requirement)
          await this.delay(this.delayBetweenCommands);
          
          // Stop if we've had 3 consecutive failures
          if (extensionAttempts >= 3) {
            console.log(`🔍 Extension scan stopped - ${extensionAttempts} consecutive failures`);
            break;
          }
        }
      }
      
      if (actualTotalTrays > totalTrays) {
        console.log(`🎉 Extended scan found ${actualTotalTrays - totalTrays} additional trays!`);
      }
      
      if (missingTrays.length > 0) {
        const foundTrays = results.filter(r => r.trayNumber > totalTrays).length;
        console.log(`📊 Gap analysis: ${missingTrays.length} missing, ${foundTrays} displaced found`);
      }

      const duration = Date.now() - startTime;
      console.log(`✅ ${machine.id} - Completed: ${results.length} trays (reported: ${totalTrays}, actual: ${actualTotalTrays}) in ${duration}ms`);
      
      return {
        machineId: machine.id,
        success: true,
        totalTrays,
        actualTotalTrays,
        missingTrays,
        scannedTrays: results.length,
        duration,
        trays: results
      };

    } catch (error) {
      console.error(`❌ ${machine.id} - Error:`, error.message);
      return { machineId: machine.id, success: false, error: error.message };
    }
  }

  /**
   * Get total tray capacity directly using GetDoorStatus command
   * Simple and direct approach without complex batch reading
   */
  async getTotalTrayCapacity(client) {
    try {
      console.log(`📊 Getting tray capacity directly...`);
      
      // Step 1: Set HostID
      await client.writeCGIValue('DB904.DBW100', '32769', 'u');
      
      // Step 2: Send GetDoorStatus command (this updates DBD142 with NumTrays)
      const responseCode = await client.sendCGICommand(0x0002, 'GetDoorStatus');
      
      if (responseCode === null) {
        console.log(`⚠️  GetDoorStatus failed, using default 40 trays`);
        return 40;
      }
      
      // Step 3: Validate response
      const validation = client.validateCommandResponse(responseCode, 0x0002);
      if (!validation.success) {
        console.log(`⚠️  GetDoorStatus validation failed: ${validation.error}, using default 40 trays`);
        return 40;
      }
      
      // Step 4: Wait for command completion
      let cmdValue = 2; // Command code
      let attempts = 0;
      const maxAttempts = 20;
      
      while (cmdValue !== 0 && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100));
        cmdValue = await client.readCGIValue('DB904.DBW2', 'u');
        attempts++;
        
        if (cmdValue === 0) break;
      }
      
      // Step 5: Read NumTrays from DBD142
      const rawNumTrays = await client.readCGIValue('DB904.DBD142', 'u');
      
      if (rawNumTrays === null) {
        console.log(`⚠️  Failed to read NumTrays, using default 40 trays`);
        return 40;
      }
      
      // Enhanced sentinel value detection
      const isSentinelValue = (val) => {
        if (val === null || val === undefined) return true;
        // Check for sentinel value (0x80000000) and nearby values
        if (val >= 2147483647 - 1000 && val <= 2147483647 + 1000) return true;
        // Check for 0x8000 (32768) and nearby values (16-bit sentinel)
        if (val >= 32768 - 100 && val <= 32768 + 100) return true;
        return false;
      };
      
      // Handle sentinel and invalid values
      if (isSentinelValue(rawNumTrays)) {
        console.log(`⚠️  Received sentinel value for tray count: ${rawNumTrays}, using default 40`);
        return 40;
      }
      
      // Handle MSB encoding (same as your C3000HTTPClient)
      let actualNumTrays = 40; // Default fallback
      
      if ((rawNumTrays & 0x80000000) !== 0) {
        // If MSB is set, extract lower 31 bits
        actualNumTrays = rawNumTrays & 0x7FFFFFFF;
      } else if (rawNumTrays > 0 && rawNumTrays < 200) {
        // Direct value if in reasonable range
        actualNumTrays = rawNumTrays;
      }
      
      // Final validation with increased limit to 1000
      if (actualNumTrays <= 0 || actualNumTrays > 1000) {
        console.log(`⚠️  Invalid tray count: ${actualNumTrays} (must be 1-1000), using default 40`);
        return 40;
      }
      
      // Warn if tray count is high but still within limits
      if (actualNumTrays > 200) {
        console.warn(`⚠️  High tray count detected: ${actualNumTrays}. This exceeds recommended maximum of 200 trays.`);
      }
      
      console.log(`📊 Total trays: ${actualNumTrays} (raw: ${rawNumTrays})`);
      return actualNumTrays;
      
    } catch (error) {
      console.error(`❌ Error getting tray capacity: ${error.message}, using default 40 trays`);
      return 40;
    }
  }

  /**
   * Get tray information using your EXISTING getTrayInfo method
   * Uses your proven C3000HTTPClient infrastructure
   */
  async getTrayInfoOptimized(client, trayNumber) {
    // Validate tray number first
    const isValidTrayNumber = (num) => {
      if (num === null || num === undefined) return false;
      // Check for sentinel values and invalid ranges
      if (num >= 2147483647 - 1000 && num <= 2147483647 + 1000) return false; // 32-bit sentinel
      if (num >= 32768 - 100 && num <= 32768 + 100) return false; // 16-bit sentinel
      if (num <= 0 || num > 1000) { // Increased limit to 1000
        console.log(`⚠️  Tray number ${num} is outside valid range (1-1000)`);
        return false;
      }
      return true;
    };

    if (!isValidTrayNumber(trayNumber)) {
      console.error(`   ⚠️  Invalid tray number: ${trayNumber}`);
      return null;
    }

    try {
      const trayInfo = await client.getTrayInfo(trayNumber);
      
      // Function to validate and clean tray data values
      const cleanValue = (value, maxReasonable, defaultValue = null) => {
        if (value === null || value === undefined) return defaultValue;
        // Check for sentinel values and invalid ranges
        if (value >= 2147483647 - 1000 && value <= 2147483647 + 1000) return defaultValue;
        if (value >= 32768 - 100 && value <= 32768 + 100) return defaultValue;
        if (value < 0 || value > maxReasonable) return defaultValue;
        return value;
      };
      
      // Clean height and weight values
      const cleanedHeight = cleanValue(trayInfo.height, 10000, null); // Max 10m height
      const cleanedWeight = cleanValue(trayInfo.weight, 10000, null); // Max 10,000kg weight
      
      // Log if we had to clean any values
      if (cleanedHeight !== trayInfo.height || cleanedWeight !== trayInfo.weight) {
        console.log(`   🧹 Cleaned tray ${trayNumber} values - ` +
                   `Height: ${trayInfo.height}->${cleanedHeight}, ` +
                   `Weight: ${trayInfo.weight}->${cleanedWeight}`);
      }
      
      return {
        trayNumber,
        height: cleanedHeight,
        weight: cleanedWeight,
        scannedAt: new Date().toISOString()
      };
      
    } catch (error) {
      console.error(`   ⚠️  Tray ${trayNumber}: ${error.message}`);
      return null;
    }
  }

  /**
   * Store tray information in database - USING EXISTING tray_data TABLE ONLY
   */
  async storeTrayInfo(machineId, trayInfo) {
    const query = `
      INSERT INTO tray_data (
        machine_id, tray_number, height, weight, last_updated
      ) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
      ON CONFLICT (machine_id, tray_number)
      DO UPDATE SET
        height = EXCLUDED.height,
        weight = EXCLUDED.weight,
        last_updated = CURRENT_TIMESTAMP
    `;

    const values = [
      machineId,
      trayInfo.trayNumber,
      trayInfo.height,  // Already in mm from your getTrayInfo method
      trayInfo.weight   // Already in kg from your getTrayInfo method
    ];

    try {
      await pool.query(query, values);
    } catch (error) {
      console.error(`   💾 Database error for tray ${trayInfo.trayNumber}:`, error.message);
    }
  }

  /**
   * Create database tables if needed - NO NEW TABLES NEEDED
   */
  async initializeDatabase() {
    console.log('🗄️  Using existing tray_data table - no new tables needed');
    // tray_data table already exists, no initialization needed
  }

  /**
   * Create tray scan history table
   */
  async createScanHistoryTable() {
    const createScanHistoryTable = `
      CREATE TABLE IF NOT EXISTS tray_scan_history (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        scan_id VARCHAR(50) UNIQUE,
        total_trays INTEGER,
        actual_total_trays INTEGER,
        successful_queries INTEGER,
        failed_queries INTEGER,
        scan_duration_ms INTEGER,
        started_at TIMESTAMP WITH TIME ZONE,
        completed_at TIMESTAMP WITH TIME ZONE,
        status VARCHAR(20) DEFAULT 'completed'
      );
      
      CREATE INDEX IF NOT EXISTS idx_tray_scan_machine ON tray_scan_history(machine_id);
      CREATE INDEX IF NOT EXISTS idx_tray_scan_date ON tray_scan_history(started_at);
    `;

    await pool.query(createScanHistoryTable);
  }

  /**
   * Record scan history
   */
  async recordScanHistory(machineId, scanResult) {
    const query = `
      INSERT INTO tray_scan_history (
        machine_id, scan_id, total_trays, actual_total_trays, successful_queries, 
        failed_queries, scan_duration_ms, started_at, completed_at, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `;

    const values = [
      machineId,
      `scan_${Date.now()}`,
      scanResult.totalTrays,
      scanResult.actualTotalTrays || scanResult.totalTrays,
      scanResult.scannedTrays,
      scanResult.actualTotalTrays ? (scanResult.actualTotalTrays - scanResult.scannedTrays) : (scanResult.totalTrays - scanResult.scannedTrays),
      scanResult.duration,
      new Date(Date.now() - scanResult.duration),
      new Date(),
      scanResult.success ? 'completed' : 'failed'
    ];

    try {
      await pool.query(query, values);
    } catch (error) {
      console.error(`Failed to record scan history for ${machineId}:`, error.message);
    }
  }

  /**
   * Delay utility
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Run complete inventory scan
   */
  async runCompleteInventory() {
    console.log('🚀 Starting Complete Tray Inventory Scan...');
    console.log('📍 Using your existing C3000HTTPClient.getTrayInfo() method');
    console.log('📍 Getting tray capacity directly via GetDoorStatus command');
    console.log('📍 Storing data in existing tray_data table (height & weight only)');
    console.log(`📍 Machines to scan: ${C3000_MACHINES.length}`);
    console.log(`⏱️  Estimated time: varies by machine capacity\n`);

    await this.initializeDatabase();
    await this.createScanHistoryTable();

    const results = [];
    const overallStartTime = Date.now();

    // Scan each machine
    for (const machine of C3000_MACHINES) {
      const result = await this.scanMachineTrays(machine);
      results.push(result);
      
      // Record scan history
      await this.recordScanHistory(machine.id, result);
      
      // Small delay between machines
      await this.delay(1000);
    }

    const totalTime = Date.now() - overallStartTime;
    
    // Summary
    console.log('\n📊 INVENTORY SCAN SUMMARY');
    console.log('='.repeat(50));
    
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    
    console.log(`✅ Successful: ${successful.length}/${results.length} machines`);
    console.log(`❌ Failed: ${failed.length}/${results.length} machines`);
    console.log(`⏱️  Total time: ${Math.round(totalTime/1000)} seconds`);
    
    if (successful.length > 0) {
      const totalTrays = successful.reduce((sum, r) => sum + r.scannedTrays, 0);
      const reportedTrays = successful.reduce((sum, r) => sum + r.totalTrays, 0);
      const actualTrays = successful.reduce((sum, r) => sum + (r.actualTotalTrays || r.totalTrays), 0);
      
      console.log(`📦 Total trays scanned: ${totalTrays}`);
      console.log(`📊 Total reported capacity: ${reportedTrays}`);
      console.log(`🎉 Total actual capacity: ${actualTrays}`);
      
      // Show capacity per machine
      console.log('\n📈 Machine Capacities:');
      successful.forEach(r => {
        const actual = r.actualTotalTrays || r.totalTrays;
        const extra = actual - r.totalTrays;
        const missing = r.missingTrays || [];
        const displaced = r.trays ? r.trays.filter(t => t.trayNumber > r.totalTrays).length : 0;
        
        console.log(`   - ${r.machineId}: ${r.totalTrays} reported, ${actual} actual${extra > 0 ? ` (+${extra} extra)` : ''}`);
        if (missing.length > 0) {
          console.log(`     Missing: [${missing.join(', ')}], Displaced found: ${displaced}`);
        }
      });
    }
    
    if (failed.length > 0) {
      console.log('\n❌ Failed machines:');
      failed.forEach(r => {
        console.log(`   - ${r.machineId}: ${r.error}`);
      });
    }

    console.log('\n🎉 Complete tray inventory now available in database!');
    console.log('💡 Query: SELECT * FROM tray_data ORDER BY machine_id, tray_number;');
    console.log('💡 History: SELECT * FROM tray_scan_history ORDER BY started_at DESC;');
    
    await pool.end();
  }
}

// Run the inventory scan
if (require.main === module) {
  const scanner = new OptimizedTrayInventoryScanner();
  scanner.runCompleteInventory().catch(console.error);
}

module.exports = OptimizedTrayInventoryScanner;
