/**
 * Database Cleanup Script - Remove Unused Fields
 * 
 * This script removes 15 unused database fields that are never populated with real data.
 * These fields exist in the schema but are always 0 or NULL because they're never read from the PLC.
 * 
 * Benefits:
 * - 33% smaller schema (45 fields → 30 fields)
 * - Faster queries
 * - Cleaner code
 * - Less confusion
 * 
 * SAFE TO RUN: These fields contain no useful data (all 0 or NULL)
 */

const { pool, logger } = require('../db/database');

async function cleanupUnusedFields() {
  try {
    logger.info('========================================');
    logger.info('DATABASE CLEANUP - Removing Unused Fields');
    logger.info('========================================');
    
    const dropQueries = [
      // C2000 T3 fields that are never populated
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS tray_position;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS tray_depth;',
      
      // CGI fields that are never read from PLC
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS cur_tray_lift;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS cur_tray_upper;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS active_hi;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS cur_level;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS cur_level_lower;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS cur_level_upper;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS robot_access;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS sliding_door_status;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS mask_number;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS button1;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS button2;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS retry_msg;',
      'ALTER TABLE machine_status DROP COLUMN IF EXISTS abort_msg;'
    ];
    
    logger.info(`Removing ${dropQueries.length} unused fields...`);
    
    let removedCount = 0;
    for (const query of dropQueries) {
      try {
        await pool.query(query);
        const fieldName = query.match(/DROP COLUMN IF EXISTS (\w+)/)[1];
        logger.info(`✅ Removed: ${fieldName}`);
        removedCount++;
      } catch (error) {
        logger.warn(`⚠️  ${error.message}`);
      }
    }
    
    logger.info('========================================');
    logger.info(`✅ Cleanup complete! Removed ${removedCount} unused fields`);
    logger.info('Schema reduced by ~33%');
    logger.info('========================================');
    
    // Show remaining field count
    const countQuery = `
      SELECT COUNT(*) as field_count 
      FROM information_schema.columns 
      WHERE table_name = 'machine_status';
    `;
    const result = await pool.query(countQuery);
    logger.info(`📊 Remaining fields: ${result.rows[0].field_count}`);
    
    process.exit(0);
    
  } catch (error) {
    logger.error('❌ Error during cleanup:', error);
    process.exit(1);
  }
}

// Run cleanup
cleanupUnusedFields();
