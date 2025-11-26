require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

async function resetDatabase() {
  try {
    console.log('🔄 Resetting database schema...');
    
    // Drop existing tables
    await pool.query('DROP TABLE IF EXISTS session_history CASCADE;');
    await pool.query('DROP TABLE IF EXISTS tray_data CASCADE;');
    await pool.query('DROP TABLE IF EXISTS machine_status CASCADE;');
    console.log('✅ Dropped existing tables');
    
    // Recreate table with complete current schema
    const createTableQuery = `
      CREATE TABLE machine_status (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        machine_type VARCHAR(10) NOT NULL CHECK (machine_type IN ('C2000', 'C3000')),
        ip VARCHAR(15) NOT NULL,
        port INTEGER NOT NULL,
        status VARCHAR(15) NOT NULL CHECK (status IN ('RUNNING', 'ERROR', 'UNKNOWN', 'OFFLINE', 'UNREACHABLE')),
        last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        
        -- T3 Protocol Data Fields (BIGINT to handle unsigned 32-bit values from PLC)
        current_tray BIGINT DEFAULT 0,
        tray_position BIGINT DEFAULT 0,
        tray_depth BIGINT DEFAULT 0,
        quantity BIGINT DEFAULT 0,
        error_code VARCHAR(10) DEFAULT '0000',
        
        -- Machine State Fields
        access_opening_active BOOLEAN DEFAULT true,
        unit_running BOOLEAN DEFAULT false,
        safety_device_ok BOOLEAN DEFAULT true,
        e1_buffer_access BOOLEAN DEFAULT false,
        e2_buffer_access BOOLEAN DEFAULT false,
        
        -- Metrics and Monitoring Fields
        total_uptime_seconds BIGINT DEFAULT 0,
        total_downtime_seconds BIGINT DEFAULT 0,
        last_downtime_start TIMESTAMP WITH TIME ZONE,
        operations_count BIGINT DEFAULT 0,
        errors_count BIGINT DEFAULT 0,
        protocol_used VARCHAR(15) DEFAULT 'UNKNOWN',
        response_time_ms INTEGER DEFAULT 0,
        consecutive_failures INTEGER DEFAULT 0,
        last_successful_poll TIMESTAMP WITH TIME ZONE,
        
        -- Uptime/Downtime tracking fields (CRITICAL for correct calculation)
        last_status_change TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        last_known_status VARCHAR(15),
        
        -- Machine lifecycle management
        is_active BOOLEAN DEFAULT true,
        
        -- Serial number for machine identification
        serial_no VARCHAR(50),
        
        -- Extended CGI fields (from C3000) - BIGINT for unsigned 32-bit PLC values
        tray_pos_flag BIGINT,
        cur_tray_lift BIGINT,
        cur_tray_upper BIGINT,
        active_hi BIGINT,
        opening_busy BIGINT,
        cur_level BIGINT,
        cur_level_lower BIGINT,
        cur_level_upper BIGINT,
        automatic_mode BIGINT,
        robot_access BIGINT,
        lift_position NUMERIC(10,2),
        sliding_door_status BIGINT,
        unknown_tray BIGINT,
        status_msg VARCHAR(10),
        mask_number BIGINT,
        button1 BIGINT,
        button2 BIGINT,
        retry_msg BIGINT,
        abort_msg BIGINT,
        current_weight BIGINT DEFAULT 0,
        tray_height BIGINT DEFAULT 0,
        
        UNIQUE(machine_id)
      );
    `;
    
    await pool.query(createTableQuery);
    console.log('✅ Created machine_status table with complete schema');
    
    // Create session_history table for accurate tracking
    const createSessionHistoryTable = `
      CREATE TABLE IF NOT EXISTS session_history (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        session_start TIMESTAMP WITH TIME ZONE NOT NULL,
        session_end TIMESTAMP WITH TIME ZONE,
        state VARCHAR(15) NOT NULL CHECK (state IN ('RUNNING', 'ERROR', 'UNREACHABLE')),
        duration_seconds BIGINT DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_machine FOREIGN KEY (machine_id) REFERENCES machine_status(machine_id) ON DELETE CASCADE
      );
      
      CREATE INDEX IF NOT EXISTS idx_session_machine_id ON session_history(machine_id);
      CREATE INDEX IF NOT EXISTS idx_session_dates ON session_history(session_start, session_end);
      CREATE INDEX IF NOT EXISTS idx_session_state ON session_history(state);
    `;
    
    await pool.query(createSessionHistoryTable);
    console.log('✅ Created session_history table');
    
    // Create tray_data table
    const createTrayTableQuery = `
      CREATE TABLE IF NOT EXISTS tray_data (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        tray_number BIGINT NOT NULL,
        height NUMERIC(10,2),
        weight NUMERIC(10,2),
        last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(machine_id, tray_number)
      );
    `;
    
    await pool.query(createTrayTableQuery);
    console.log('✅ Created tray_data table');
    
    // Create indexes for better query performance
    const createIndexQuery = `
      CREATE INDEX idx_machine_status_machine_id ON machine_status(machine_id);
      CREATE INDEX idx_machine_status_last_updated ON machine_status(last_updated);
      CREATE INDEX idx_machine_status_status ON machine_status(status);
      CREATE INDEX idx_machine_status_machine_type ON machine_status(machine_type);
      CREATE INDEX IF NOT EXISTS idx_tray_data_machine_id ON tray_data(machine_id);
    `;
    
    await pool.query(createIndexQuery);
    console.log('✅ Created indexes');
    
    console.log('🎉 Database reset complete!');
    console.log('ℹ️  All machine data has been cleared. Restart the backend to repopulate.');
    
  } catch (error) {
    console.error('❌ Error resetting database:', error);
  } finally {
    await pool.end();
  }
}

resetDatabase();
