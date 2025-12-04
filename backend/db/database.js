const { Pool } = require('pg');
const winston = require('winston');

// Configure logger with Indian Standard Time (IST)
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp({
      format: () => {
        // Return timestamp in Indian Standard Time (Asia/Kolkata - UTC+5:30)
        return new Date().toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        });
      }
    }),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp }) => {
          return `${timestamp} [${level}]: ${message}`;
        })
      )
    })
  ]
});

// PostgreSQL connection configuration
const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'machine_monitoring',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
});

// Database initialization
async function initializeDatabase() {
  try {
    // First create basic table if it doesn't exist
    const createBasicTableQuery = `
      CREATE TABLE IF NOT EXISTS machine_status (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        machine_type VARCHAR(10) NOT NULL CHECK (machine_type IN ('C2000', 'C3000')),
        ip VARCHAR(15) NOT NULL,
        port INTEGER NOT NULL,
        status VARCHAR(15) NOT NULL CHECK (status IN ('RUNNING', 'ERROR', 'UNKNOWN', 'OFFLINE', 'UNREACHABLE')),
        last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(machine_id)
      );
    `;

    await pool.query(createBasicTableQuery);
    
    // Now add new columns if they don't exist
    const alterTableQueries = [
      // Existing basic fields (BIGINT to handle unsigned 32-bit PLC values)
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS current_tray BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS tray_position BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS tray_depth BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS quantity BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS error_code VARCHAR(10) DEFAULT '0000';`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS access_opening_active BOOLEAN DEFAULT true;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS unit_running BOOLEAN DEFAULT false;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS safety_device_ok BOOLEAN DEFAULT true;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS e1_buffer_access BOOLEAN DEFAULT false;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS e2_buffer_access BOOLEAN DEFAULT false;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS total_uptime_seconds BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS total_downtime_seconds BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS last_downtime_start TIMESTAMP WITH TIME ZONE;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS operations_count BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS errors_count BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS protocol_used VARCHAR(15) DEFAULT 'UNKNOWN';`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS response_time_ms INTEGER DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS last_successful_poll TIMESTAMP WITH TIME ZONE;`,
      
      // NEW: Extended CGI fields from GetDoorStatus (v1.24) - BIGINT for unsigned 32-bit PLC values
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS tray_pos_flag BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS cur_tray_lift BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS cur_tray_upper BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS active_hi BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS opening_busy BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS cur_level BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS total_trays INTEGER;`,  // Total tray capacity from DBD142
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS cur_level_lower BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS cur_level_upper BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS automatic_mode BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS robot_access BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS lift_position NUMERIC(10,2);`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS sliding_door_status BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS unknown_tray BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS status_msg VARCHAR(10);`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS mask_number BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS button1 BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS button2 BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS retry_msg BIGINT;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS abort_msg BIGINT;`,
      
      // Real-time tray data (BIGINT for unsigned 32-bit PLC values)
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS current_weight BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS tray_height BIGINT DEFAULT 0;`,
      
      // CRITICAL: Add missing error message fields (were being logged but not saved!)
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS opening_msg BIGINT DEFAULT 0;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS machine_msg BIGINT DEFAULT 0;`,
      
      // Uptime/Downtime tracking fields
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS last_status_change TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;`,
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS last_known_status VARCHAR(15);`,
      
      // Machine lifecycle management
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;`,
      
      // Serial number for machine identification
      `ALTER TABLE machine_status ADD COLUMN IF NOT EXISTS serial_no VARCHAR(50);`
    ];
    
    // MIGRATION: Convert existing INTEGER columns to BIGINT to handle unsigned 32-bit PLC values
    const migrationQueries = [
      `ALTER TABLE machine_status ALTER COLUMN current_tray TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN tray_position TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN tray_depth TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN quantity TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN tray_pos_flag TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN cur_tray_lift TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN cur_tray_upper TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN active_hi TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN opening_busy TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN cur_level TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN cur_level_lower TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN cur_level_upper TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN automatic_mode TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN robot_access TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN sliding_door_status TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN unknown_tray TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN mask_number TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN button1 TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN button2 TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN retry_msg TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN abort_msg TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN current_weight TYPE BIGINT;`,
      `ALTER TABLE machine_status ALTER COLUMN tray_height TYPE BIGINT;`
    ];

    // Create session history table for accurate multi-session tracking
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

    // Create tray visits table for tracking tray arrival/departure events
    const createTrayVisitsTable = `
      CREATE TABLE IF NOT EXISTS tray_visits (
        id SERIAL PRIMARY KEY,
        machine_id VARCHAR(50) NOT NULL,
        tray_number BIGINT NOT NULL,
        arrival_time TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        departure_time TIMESTAMP WITH TIME ZONE,
        duration_seconds INTEGER,
        tray_height BIGINT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_tray_machine FOREIGN KEY (machine_id) REFERENCES machine_status(machine_id) ON DELETE CASCADE
      );
      
      CREATE INDEX IF NOT EXISTS idx_tray_visits_machine_id ON tray_visits(machine_id);
      CREATE INDEX IF NOT EXISTS idx_tray_visits_tray_number ON tray_visits(tray_number);
      CREATE INDEX IF NOT EXISTS idx_tray_visits_arrival ON tray_visits(arrival_time);
      CREATE INDEX IF NOT EXISTS idx_tray_visits_machine_tray ON tray_visits(machine_id, tray_number);
    `;

    await pool.query(createTrayVisitsTable);

    // Execute all ALTER TABLE statements
    for (const query of alterTableQueries) {
      try {
        await pool.query(query);
      } catch (error) {
        // Ignore errors for columns that already exist
        if (!error.message.includes('already exists')) {
          logger.warn(`Warning during schema migration: ${error.message}`);
        }
      }
    }
    
    // Execute migration queries to convert INTEGER to BIGINT
    logger.info('Running data type migrations (INTEGER -> BIGINT)...');
    for (const query of migrationQueries) {
      try {
        await pool.query(query);
      } catch (error) {
        // Ignore errors if column doesn't exist or is already BIGINT
        if (!error.message.includes('does not exist') && !error.message.includes('cannot be cast')) {
          logger.warn(`Migration warning: ${error.message}`);
        }
      }
    }
    logger.info('Data type migrations completed');
    
    // Update existing schema constraints and field sizes
    const schemaUpdateQueries = [
      // Update status field to allow UNREACHABLE and increase size
      `ALTER TABLE machine_status ALTER COLUMN status TYPE VARCHAR(15);`,
      `ALTER TABLE machine_status DROP CONSTRAINT IF EXISTS machine_status_status_check;`,
      `ALTER TABLE machine_status ADD CONSTRAINT machine_status_status_check CHECK (status IN ('RUNNING', 'ERROR', 'UNKNOWN', 'OFFLINE', 'UNREACHABLE'));`,
      // Update protocol_used field size
      `ALTER TABLE machine_status ALTER COLUMN protocol_used TYPE VARCHAR(15);`
    ];
    
    for (const query of schemaUpdateQueries) {
      try {
        await pool.query(query);
      } catch (error) {
        // Log but don't fail on schema update errors
        logger.warn(`Schema update warning: ${error.message}`);
      }
    }
    
    // Create tray data table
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
    
    // Create index for faster queries
    const createIndexQuery = `
      CREATE INDEX IF NOT EXISTS idx_machine_status_machine_id ON machine_status(machine_id);
      CREATE INDEX IF NOT EXISTS idx_machine_status_last_updated ON machine_status(last_updated);
      CREATE INDEX IF NOT EXISTS idx_tray_data_machine_id ON tray_data(machine_id);
      -- PERFORMANCE FIX: Add missing composite indexes for performance
      CREATE INDEX IF NOT EXISTS idx_machine_status_status_active ON machine_status(status, is_active);
      CREATE INDEX IF NOT EXISTS idx_tray_visits_machine_tray ON tray_visits(machine_id, tray_number);
    `;
    
    await pool.query(createIndexQuery);
    
    logger.info('Database initialized successfully');
  } catch (error) {
    logger.error('Error initializing database:', error);
    throw error;
  }
}

// Insert or update machine status with enhanced metrics
async function upsertMachineStatus(machineId, machineType, ip, port, status, detailedData = {}, serialNo = null) {
  const query = `
    INSERT INTO machine_status (
      machine_id, machine_type, ip, port, status,
      current_tray, tray_position, tray_depth, quantity, error_code,
      access_opening_active, unit_running, safety_device_ok,
      e1_buffer_access, e2_buffer_access, protocol_used, response_time_ms,
      consecutive_failures, last_successful_poll,
      tray_pos_flag, cur_tray_lift, cur_tray_upper, active_hi, opening_busy,
      cur_level, total_trays, cur_level_lower, cur_level_upper, automatic_mode, robot_access,
      lift_position, sliding_door_status, unknown_tray, status_msg, mask_number,
      button1, button2, retry_msg, abort_msg, current_weight, tray_height,
      opening_msg, machine_msg,
      serial_no, last_updated, is_active
    )
    VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
      $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40,
      $41, $42, $43, $44, CURRENT_TIMESTAMP, true
    )
    ON CONFLICT (machine_id) 
    DO UPDATE SET 
      ip = EXCLUDED.ip,
      port = EXCLUDED.port,
      status = EXCLUDED.status,
      serial_no = EXCLUDED.serial_no,
      current_tray = EXCLUDED.current_tray,
      tray_position = EXCLUDED.tray_position,
      tray_depth = EXCLUDED.tray_depth,
      quantity = EXCLUDED.quantity,
      error_code = EXCLUDED.error_code,
      access_opening_active = EXCLUDED.access_opening_active,
      unit_running = EXCLUDED.unit_running,
      safety_device_ok = EXCLUDED.safety_device_ok,
      e1_buffer_access = EXCLUDED.e1_buffer_access,
      e2_buffer_access = EXCLUDED.e2_buffer_access,
      protocol_used = EXCLUDED.protocol_used,
      response_time_ms = EXCLUDED.response_time_ms,
      -- Extended CGI fields
      tray_pos_flag = EXCLUDED.tray_pos_flag,
      cur_tray_lift = EXCLUDED.cur_tray_lift,
      cur_tray_upper = EXCLUDED.cur_tray_upper,
      active_hi = EXCLUDED.active_hi,
      opening_busy = EXCLUDED.opening_busy,
      cur_level = EXCLUDED.cur_level,
      total_trays = EXCLUDED.total_trays,
      cur_level_lower = EXCLUDED.cur_level_lower,
      cur_level_upper = EXCLUDED.cur_level_upper,
      automatic_mode = EXCLUDED.automatic_mode,
      robot_access = EXCLUDED.robot_access,
      lift_position = EXCLUDED.lift_position,
      sliding_door_status = EXCLUDED.sliding_door_status,
      unknown_tray = EXCLUDED.unknown_tray,
      status_msg = EXCLUDED.status_msg,
      mask_number = EXCLUDED.mask_number,
      button1 = EXCLUDED.button1,
      button2 = EXCLUDED.button2,
      retry_msg = EXCLUDED.retry_msg,
      abort_msg = EXCLUDED.abort_msg,
      current_weight = EXCLUDED.current_weight,
      tray_height = EXCLUDED.tray_height,
      opening_msg = EXCLUDED.opening_msg,
      machine_msg = EXCLUDED.machine_msg,
      -- Counters and tracking
      consecutive_failures = CASE WHEN EXCLUDED.status = 'RUNNING' THEN 0 ELSE machine_status.consecutive_failures + 1 END,
      last_successful_poll = CASE WHEN EXCLUDED.status = 'RUNNING' THEN CURRENT_TIMESTAMP ELSE machine_status.last_successful_poll END,
      operations_count = CASE WHEN EXCLUDED.status = 'RUNNING' THEN machine_status.operations_count + 1 ELSE machine_status.operations_count END,
      errors_count = CASE WHEN EXCLUDED.status = 'ERROR' THEN machine_status.errors_count + 1 ELSE machine_status.errors_count END,
      
      -- UPTIME/DOWNTIME TRACKING - Only ERROR counts as downtime
      -- UNREACHABLE = monitoring issue (unknown machine state), NOT downtime
      -- Accumulate uptime when leaving RUNNING state (to ERROR, UNREACHABLE, etc.)
      total_uptime_seconds = CASE 
        -- Only accumulate if status is actually changing from RUNNING to something else
        WHEN machine_status.status = 'RUNNING' AND EXCLUDED.status != 'RUNNING' 
             AND machine_status.last_status_change IS NOT NULL THEN 
          machine_status.total_uptime_seconds + GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - machine_status.last_status_change)))
        ELSE machine_status.total_uptime_seconds
      END,
      
      -- Accumulate downtime ONLY when leaving ERROR state
      -- UNREACHABLE is excluded because it's a monitoring issue, not machine downtime
      total_downtime_seconds = CASE 
        -- Only accumulate if status is actually changing from ERROR to something else
        WHEN machine_status.status = 'ERROR' AND EXCLUDED.status != 'ERROR'
             AND machine_status.last_status_change IS NOT NULL THEN 
          machine_status.total_downtime_seconds + GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - machine_status.last_status_change)))
        ELSE machine_status.total_downtime_seconds
      END,
      
      -- Track the meaningful status (RUNNING or ERROR, ignore UNREACHABLE)
      last_known_status = CASE 
        WHEN EXCLUDED.status IN ('RUNNING', 'ERROR') THEN EXCLUDED.status
        ELSE COALESCE(machine_status.last_known_status, 'UNKNOWN')
      END,
      
      -- Update timestamp ONLY when status actually changes
      last_status_change = CASE 
        WHEN machine_status.status != EXCLUDED.status THEN CURRENT_TIMESTAMP
        WHEN machine_status.last_status_change IS NULL THEN CURRENT_TIMESTAMP
        ELSE machine_status.last_status_change
      END,
      last_updated = CURRENT_TIMESTAMP,
      is_active = true
    RETURNING *;
  `;
  
  try {
    const params = [
      // $1-$5: Basic machine info
      machineId, machineType, ip, port, status,
      // $6-$15: Existing basic fields
      detailedData.current_tray || detailedData.currentTray || 0,
      detailedData.tray_position || detailedData.trayPosition || 0,
      detailedData.tray_depth || detailedData.trayDepth || 0,
      detailedData.quantity || 0,
      detailedData.error_code || detailedData.errorCode || '0000',
      detailedData.access_opening_active ?? detailedData.accessOpeningActive ?? true,
      detailedData.unit_running ?? detailedData.unitRunning ?? false,
      detailedData.safety_device_ok ?? detailedData.safetyDeviceOk ?? true,
      detailedData.e1_buffer_access || detailedData.e1BufferAccess || false,
      detailedData.e2_buffer_access || detailedData.e2BufferAccess || false,
      // $16-$19: Protocol & timing
      detailedData.protocol_used || detailedData.protocolUsed || 'UNKNOWN',
      detailedData.response_time_ms || detailedData.responseTimeMs || 0,
      detailedData.consecutive_failures ?? detailedData.consecutiveFailures ?? 0,
      status === 'RUNNING' ? new Date() : (detailedData.last_successful_poll ?? detailedData.lastSuccessfulPoll ?? null),
      // $20-$38: NEW Extended CGI fields
      detailedData.tray_pos_flag !== undefined ? detailedData.tray_pos_flag : null,
      detailedData.cur_tray_lift !== undefined ? detailedData.cur_tray_lift : null,
      detailedData.cur_tray_upper !== undefined ? detailedData.cur_tray_upper : null,
      detailedData.active_hi !== undefined ? detailedData.active_hi : null,
      detailedData.opening_busy !== undefined ? detailedData.opening_busy : null,
      detailedData.cur_level !== undefined ? detailedData.cur_level : null,
      // Validate total_trays to prevent corruption (max 1000 trays for Kardex machines)
      // Reject sentinel values with MSB set (0x80000000 range: 2147483648+)
      (detailedData.total_trays !== undefined && 
       detailedData.total_trays > 0 && 
       detailedData.total_trays <= 1000 &&
       detailedData.total_trays < 2147483648 - 1000) 
        ? detailedData.total_trays : null,  // $26: Total tray capacity
      detailedData.cur_level_lower !== undefined ? detailedData.cur_level_lower : null,
      detailedData.cur_level_upper !== undefined ? detailedData.cur_level_upper : null,
      detailedData.automatic_mode !== undefined ? detailedData.automatic_mode : null,
      detailedData.robot_access !== undefined ? detailedData.robot_access : null,
      detailedData.lift_position !== undefined ? detailedData.lift_position : null,
      detailedData.sliding_door_status !== undefined ? detailedData.sliding_door_status : null,
      detailedData.unknown_tray !== undefined ? detailedData.unknown_tray : null,
      detailedData.status_msg || null,
      detailedData.mask_number !== undefined ? detailedData.mask_number : null,
      detailedData.button1 !== undefined ? detailedData.button1 : null,
      detailedData.button2 !== undefined ? detailedData.button2 : null,
      detailedData.retry_msg !== undefined ? detailedData.retry_msg : null,
      detailedData.abort_msg !== undefined ? detailedData.abort_msg : null,
      detailedData.current_weight || 0,
      detailedData.tray_height || 0,
      // $41-$42: CRITICAL error message fields
      detailedData.opening_msg || 0,
      detailedData.machine_msg || 0,
      // $43: Serial number
      serialNo
    ];
    
    // Get old state before update for session tracking
    const oldStateQuery = `SELECT status, last_known_status FROM machine_status WHERE machine_id = $1`;
    const oldStateResult = await pool.query(oldStateQuery, [machineId]);
    const oldStatus = oldStateResult.rows[0]?.status;
    const oldKnownStatus = oldStateResult.rows[0]?.last_known_status;
    
    // Execute the upsert
    const result = await pool.query(query, params);
    const newStatus = result.rows[0].status;
    
    // Log session change ONLY when transitioning between meaningful states (RUNNING/ERROR)
    // Ignore UNREACHABLE as it's a monitoring issue, not a machine state
    const meaningfulOldStatus = oldKnownStatus || oldStatus;
    const isOldMeaningful = meaningfulOldStatus && ['RUNNING', 'ERROR'].includes(meaningfulOldStatus);
    const isNewMeaningful = ['RUNNING', 'ERROR'].includes(newStatus);
    
    // Only log session changes after machine exists in database
    try {
      if (isOldMeaningful && isNewMeaningful && meaningfulOldStatus !== newStatus) {
        // Transition between RUNNING ↔ ERROR
        await logSessionChange(machineId, newStatus, meaningfulOldStatus);
      } else if (!oldStatus && isNewMeaningful) {
        // New machine, start first session
        await logSessionChange(machineId, newStatus, null);
      } else if (isNewMeaningful && !isOldMeaningful) {
        // Coming from UNREACHABLE/UNKNOWN to RUNNING/ERROR - start new session without closing old
        await logSessionChange(machineId, newStatus, null);
      } else if (isOldMeaningful && newStatus === 'UNREACHABLE') {
        // CRITICAL FIX: Transitioning from RUNNING/ERROR to UNREACHABLE - close open session
        // This prevents false downtime accumulation when machine becomes unreachable
        await logSessionChange(machineId, 'UNREACHABLE', meaningfulOldStatus);
      }
    } catch (sessionError) {
      // Log but don't fail the main operation if session tracking fails
      logger.warn(`Session tracking failed for ${machineId}: ${sessionError.message}`);
    }
    
    return result.rows[0];
  } catch (error) {
    logger.error(`Error upserting machine status for ${machineId}:`, error);
    throw error;
  }
}

// Get all machine statuses with enhanced metrics
async function getAllMachineStatuses(includeInactive = false) {
  const activeFilter = includeInactive ? '' : 'WHERE is_active = true';
  const query = `
    SELECT 
      machine_id, machine_type, ip, port, status, serial_no,
      current_tray, tray_position, tray_depth, quantity, error_code,
      access_opening_active, unit_running, safety_device_ok,
      e1_buffer_access, e2_buffer_access, protocol_used, response_time_ms,
      consecutive_failures, operations_count, errors_count,
      total_uptime_seconds, total_downtime_seconds,
      last_successful_poll, last_updated, created_at,
      last_status_change, last_known_status,
      -- Extended CGI fields
      tray_height, current_weight, lift_position, opening_busy, status_msg, automatic_mode,
      opening_msg, machine_msg, total_trays,
      EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_updated)) as seconds_since_update,
      -- Current uptime: ONLY ongoing session time if currently RUNNING
      CASE 
        WHEN status = 'RUNNING' AND last_status_change IS NOT NULL THEN 
          GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_status_change)))
        ELSE 0
      END as current_uptime_seconds,
      -- Current downtime: ONLY ongoing session time if currently ERROR
      -- UNREACHABLE is NOT downtime (it's a monitoring issue, machine state unknown)
      CASE 
        WHEN status = 'ERROR' AND last_status_change IS NOT NULL THEN 
          GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_status_change)))
        ELSE 0
      END as current_downtime_seconds,
      is_active
    FROM machine_status
    ${activeFilter}
    ORDER BY machine_type, machine_id;
  `;
  
  try {
    const result = await pool.query(query);
    return result.rows;
  } catch (error) {
    logger.error('Error getting all machine statuses:', error);
    throw error;
  }
}

// Get machine status by ID
async function getMachineStatus(machineId) {
  const query = `
    SELECT machine_id, machine_type, ip, port, status, last_updated
    FROM machine_status
    WHERE machine_id = $1;
  `;
  
  try {
    const result = await pool.query(query, [machineId]);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error getting machine status for ${machineId}:`, error);
    throw error;
  }
}

// Health check for database connection
async function checkDatabaseHealth() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (error) {
    logger.error('Database health check failed:', error);
    return false;
  }
}

// Graceful shutdown
async function closeDatabase() {
  try {
    await pool.end();
    logger.info('Database connection pool closed');
  } catch (error) {
    logger.error('Error closing database connection:', error);
  }
}

// Upsert tray data (insert or update)
async function upsertTrayData(machineId, trayNumber, height, weight) {
  const query = `
    INSERT INTO tray_data (machine_id, tray_number, height, weight, last_updated)
    VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
    ON CONFLICT (machine_id, tray_number)
    DO UPDATE SET
      height = EXCLUDED.height,
      weight = EXCLUDED.weight,
      last_updated = CURRENT_TIMESTAMP
    RETURNING *;
  `;
  
  try {
    const result = await pool.query(query, [machineId, trayNumber, height, weight]);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error upserting tray data for ${machineId}, tray ${trayNumber}:`, error);
    throw error;
  }
}

// Get all tray data for a specific machine
async function getTrayDataByMachine(machineId) {
  const query = `
    SELECT tray_number, height, weight, last_updated
    FROM tray_data
    WHERE machine_id = $1
    ORDER BY tray_number ASC;
  `;
  
  try {
    const result = await pool.query(query, [machineId]);
    return result.rows;
  } catch (error) {
    logger.error(`Error getting tray data for ${machineId}:`, error);
    throw error;
  }
}

// PERFORMANCE FIX: Get tray data for multiple machines in one query (batch fetch)
async function getTrayDataByMachines(machineIds) {
  if (!machineIds || machineIds.length === 0) {
    return {};
  }
  
  const placeholders = machineIds.map((_, i) => `$${i + 1}`).join(',');
  const query = `
    SELECT machine_id, tray_number, height, weight, last_updated
    FROM tray_data
    WHERE machine_id IN (${placeholders})
    ORDER BY machine_id, tray_number ASC;
  `;
  
  try {
    const result = await pool.query(query, machineIds);
    
    // Group by machine_id for easy lookup
    const trayDataMap = {};
    machineIds.forEach(id => {
      trayDataMap[id] = [];
    });
    
    result.rows.forEach(row => {
      trayDataMap[row.machine_id].push({
        tray_number: row.tray_number,
        height: row.height,
        weight: row.weight,
        last_updated: row.last_updated
      });
    });
    
    return trayDataMap;
  } catch (error) {
    logger.error(`Error getting batch tray data:`, error);
    throw error;
  }
}

// Close previous session and start new session when state changes
async function logSessionChange(machineId, newState, oldState) {
  try {
    // Verify machine exists before logging session
    const machineCheck = await pool.query(
      'SELECT machine_id FROM machine_status WHERE machine_id = $1',
      [machineId]
    );
    
    if (machineCheck.rows.length === 0) {
      logger.warn(`Cannot log session for non-existent machine: ${machineId}`);
      return;
    }
    
    // Close ANY open session when state changes (including when entering UNREACHABLE)
    // This prevents double-counting when machine goes: RUNNING → UNREACHABLE → RUNNING
    if (oldState && oldState !== newState) {
      const closeQuery = `
        UPDATE session_history
        SET session_end = CURRENT_TIMESTAMP,
            duration_seconds = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - session_start))
        WHERE machine_id = $1 
          AND session_end IS NULL
          AND state IN ('RUNNING', 'ERROR')
        RETURNING *;
      `;
      const result = await pool.query(closeQuery, [machineId]);
      if (result.rows.length > 0) {
        logger.debug(`Closed ${oldState} session for ${machineId} (duration: ${result.rows[0].duration_seconds}s)`);
      }
    }
    
    // Start new session for RUNNING or ERROR states only (ignore UNREACHABLE)
    // UNREACHABLE = monitoring issue, not counted in uptime/downtime
    if (newState === 'RUNNING' || newState === 'ERROR') {
      const insertQuery = `
        INSERT INTO session_history (machine_id, session_start, state)
        VALUES ($1, CURRENT_TIMESTAMP, $2)
        RETURNING *;
      `;
      await pool.query(insertQuery, [machineId, newState]);
      logger.debug(`New session started for ${machineId}: ${newState}`);
    }
  } catch (error) {
    logger.error(`Error logging session change for ${machineId}:`, error);
    // Don't throw - session tracking shouldn't break main flow
  }
}

// Get session-based uptime/downtime within date range
async function getSessionStats(machineId, startDate, endDate) {
  const query = `
    WITH sessions AS (
      SELECT 
        machine_id,
        session_start,
        COALESCE(session_end, CURRENT_TIMESTAMP) as session_end,
        state,
        EXTRACT(EPOCH FROM (COALESCE(session_end, CURRENT_TIMESTAMP) - session_start)) as duration
      FROM session_history
      WHERE machine_id = $1
        AND state IN ('RUNNING', 'ERROR')
        AND session_start < $3
        AND COALESCE(session_end, CURRENT_TIMESTAMP) > $2
    ),
    overlapped AS (
      SELECT
        machine_id,
        state,
        -- Calculate overlap with date range
        EXTRACT(EPOCH FROM (
          LEAST(session_end, $3::timestamp) - 
          GREATEST(session_start, $2::timestamp)
        )) as overlap_seconds
      FROM sessions
    )
    SELECT 
      SUM(CASE WHEN state = 'RUNNING' THEN overlap_seconds ELSE 0 END) as uptime_seconds,
      SUM(CASE WHEN state = 'ERROR' THEN overlap_seconds ELSE 0 END) as downtime_seconds,
      COUNT(CASE WHEN state = 'RUNNING' THEN 1 END) as running_sessions,
      COUNT(CASE WHEN state = 'ERROR' THEN 1 END) as error_sessions
    FROM overlapped;
  `;
  
  try {
    const result = await pool.query(query, [machineId, startDate, endDate]);
    return result.rows[0] || {
      uptime_seconds: 0,
      downtime_seconds: 0,
      running_sessions: 0,
      error_sessions: 0
    };
  } catch (error) {
    logger.error(`Error getting session stats for ${machineId}:`, error);
    throw error;
  }
}

// Get session stats for all machines within date range
async function getAllMachinesSessionStats(startDate, endDate) {
  const query = `
    WITH sessions AS (
      SELECT 
        machine_id,
        session_start,
        COALESCE(session_end, CURRENT_TIMESTAMP) as session_end,
        state
      FROM session_history
      WHERE state IN ('RUNNING', 'ERROR')
        AND session_start < $2
        AND COALESCE(session_end, CURRENT_TIMESTAMP) > $1
    ),
    overlapped AS (
      SELECT
        machine_id,
        state,
        session_start,
        EXTRACT(EPOCH FROM (
          LEAST(session_end, $2::timestamp) - 
          GREATEST(session_start, $1::timestamp)
        )) as overlap_seconds
      FROM sessions
    )
    SELECT 
      machine_id,
      SUM(CASE WHEN state = 'RUNNING' THEN overlap_seconds ELSE 0 END) as uptime_seconds,
      SUM(CASE WHEN state = 'ERROR' THEN overlap_seconds ELSE 0 END) as downtime_seconds,
      COUNT(CASE WHEN state = 'RUNNING' THEN 1 END) as running_sessions,
      COUNT(CASE WHEN state = 'ERROR' THEN 1 END) as error_sessions
    FROM overlapped
    GROUP BY machine_id;
  `;
  
  try {
    const result = await pool.query(query, [startDate, endDate]);
    return result.rows;
  } catch (error) {
    logger.error('Error getting all machines session stats:', error);
    throw error;
  }
}

// Get IDs of all active machines
async function getActiveMachineIds() {
  const query = `SELECT machine_id FROM machine_status WHERE is_active = true;`;
  try {
    const result = await pool.query(query);
    return result.rows.map(row => row.machine_id);
  } catch (error) {
    logger.error('Error getting active machine IDs:', error);
    throw error;
  }
}

// Mark machines as inactive
async function markMachinesInactive(machineIds) {
  if (!machineIds || machineIds.length === 0) return;
  
  const query = `
    UPDATE machine_status 
    SET is_active = false 
    WHERE machine_id = ANY($1);
  `;
  
  try {
    await pool.query(query, [machineIds]);
    logger.info(`Marked ${machineIds.length} machines as inactive`);
  } catch (error) {
    logger.error('Error marking machines as inactive:', error);
    throw error;
  }
}

// Mark machines as active
async function markMachinesActive(machineIds) {
  if (!machineIds || machineIds.length === 0) return;
  
  const query = `
    UPDATE machine_status 
    SET is_active = true 
    WHERE machine_id = ANY($1);
  `;
  
  try {
    await pool.query(query, [machineIds]);
    logger.info(`Marked ${machineIds.length} machines as active`);
  } catch (error) {
    logger.error('Error marking machines as active:', error);
    throw error;
  }
}

// Record tray arrival (new tray detected)
async function recordTrayArrival(machineId, trayNumber, trayHeight = null) {
  const query = `
    INSERT INTO tray_visits (machine_id, tray_number, arrival_time, tray_height)
    VALUES ($1, $2, CURRENT_TIMESTAMP, $3)
    RETURNING id;
  `;
  
  try {
    const result = await pool.query(query, [machineId, trayNumber, trayHeight]);
    logger.debug(`Tray arrival recorded: Machine=${machineId}, Tray=${trayNumber}, ID=${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (error) {
    logger.error(`Error recording tray arrival: ${error.message}`);
    throw error;
  }
}

// Record tray departure (tray left the access opening)
async function recordTrayDeparture(machineId, trayNumber) {
  const query = `
    UPDATE tray_visits 
    SET 
      departure_time = CURRENT_TIMESTAMP,
      duration_seconds = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - arrival_time))::INTEGER
    WHERE machine_id = $1 
      AND tray_number = $2 
      AND departure_time IS NULL
    RETURNING id, duration_seconds;
  `;
  
  try {
    const result = await pool.query(query, [machineId, trayNumber]);
    if (result.rows.length > 0) {
      logger.debug(`Tray departure recorded: Machine=${machineId}, Tray=${trayNumber}, Duration=${result.rows[0].duration_seconds}s`);
      return result.rows[0];
    }
    return null;
  } catch (error) {
    logger.error(`Error recording tray departure: ${error.message}`);
    throw error;
  }
}

// Get tray visit count for a specific tray
async function getTrayVisitCount(machineId, trayNumber, timeRange = null) {
  let query = `
    SELECT COUNT(*) as total_visits
    FROM tray_visits
    WHERE machine_id = $1 AND tray_number = $2
  `;
  
  const params = [machineId, trayNumber];
  
  if (timeRange) {
    query += ` AND arrival_time >= $3`;
    params.push(timeRange);
  }
  
  try {
    const result = await pool.query(query, params);
    return result.rows[0].total_visits;
  } catch (error) {
    logger.error(`Error getting tray visit count: ${error.message}`);
    return 0;
  }
}

// Get tray visit statistics (today, session, all-time)
async function getTrayVisitStats(machineId, trayNumber) {
  const query = `
    SELECT 
      COUNT(*) as all_time_visits,
      COUNT(*) FILTER (WHERE arrival_time >= CURRENT_DATE) as today_visits,
      MAX(arrival_time) as last_visit,
      AVG(duration_seconds) FILTER (WHERE duration_seconds IS NOT NULL) as avg_duration_seconds
    FROM tray_visits
    WHERE machine_id = $1 AND tray_number = $2;
  `;
  
  try {
    const result = await pool.query(query, [machineId, trayNumber]);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error getting tray visit stats: ${error.message}`);
    return { all_time_visits: 0, today_visits: 0, last_visit: null, avg_duration_seconds: null };
  }
}

// Get last known tray state for all machines (for restoring state on startup)
async function getLastKnownTrayStates() {
  const query = `
    WITH latest_visits AS (
      SELECT DISTINCT ON (machine_id)
        machine_id,
        tray_number,
        arrival_time,
        departure_time
      FROM tray_visits
      ORDER BY machine_id, arrival_time DESC
    )
    SELECT 
      machine_id,
      tray_number,
      arrival_time as last_seen
    FROM latest_visits
    WHERE departure_time IS NULL;
  `;
  
  try {
    const result = await pool.query(query);
    return result.rows;
  } catch (error) {
    logger.error(`Error getting last known tray states: ${error.message}`);
    return [];
  }
}

// Close all open sessions (called on server shutdown to prevent false downtime counting)
async function closeAllOpenSessions() {
  const sessionQuery = `
    UPDATE session_history
    SET 
      session_end = CURRENT_TIMESTAMP,
      duration_seconds = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - session_start))
    WHERE session_end IS NULL
      AND state IN ('RUNNING', 'ERROR')
    RETURNING machine_id, state, duration_seconds;
  `;
  
  // CRITICAL FIX: Finalize downtime AND transition to UNREACHABLE to prevent false accumulation
  // When server shuts down, machines become unreachable (service is off)
  // This prevents downtime from continuing to accumulate during service downtime
  const clearDowntimeQuery = `
    UPDATE machine_status
    SET 
      -- Transition to UNREACHABLE (service is stopping, machines are no longer reachable)
      status = 'UNREACHABLE',
      -- Save the last known operational status (RUNNING or ERROR)
      last_known_status = CASE 
        WHEN status IN ('RUNNING', 'ERROR') THEN status
        ELSE COALESCE(last_known_status, 'UNKNOWN')
      END,
      -- Update timestamp
      last_status_change = CURRENT_TIMESTAMP,
      last_updated = CURRENT_TIMESTAMP
    WHERE is_active = true
    RETURNING machine_id, total_downtime_seconds, last_known_status;
  `;
  
  try {
    // Close sessions in session_history
    const sessionResult = await pool.query(sessionQuery);
    if (sessionResult.rows.length > 0) {
      logger.info(`Closed ${sessionResult.rows.length} open session(s) on shutdown:`);
      sessionResult.rows.forEach(row => {
        logger.info(`  └─ ${row.machine_id}: ${row.state} session (${Math.round(row.duration_seconds)}s)`);
      });
    }
    
    // Clear downtime tracking and transition to UNREACHABLE
    const downtimeResult = await pool.query(clearDowntimeQuery);
    if (downtimeResult.rows.length > 0) {
      logger.info(`Finalized downtime and transitioned ${downtimeResult.rows.length} machine(s) to UNREACHABLE on shutdown:`);
      downtimeResult.rows.forEach(row => {
        logger.info(`  └─ ${row.machine_id}: Last status was ${row.last_known_status}`);
      });
    }
    
    return sessionResult.rows.length;
  } catch (error) {
    logger.error(`Error closing open sessions: ${error.message}`);
    return 0;
  }
}

// Get most active trays for a machine
async function getMostActiveTrays(machineId, limit = 10) {
  const query = `
    SELECT 
      tray_number,
      COUNT(*) as visit_count,
      MAX(arrival_time) as last_visit,
      AVG(duration_seconds) FILTER (WHERE duration_seconds IS NOT NULL) as avg_duration_seconds
    FROM tray_visits
    WHERE machine_id = $1
    GROUP BY tray_number
    ORDER BY visit_count DESC
    LIMIT $2;
  `;
  
  try {
    const result = await pool.query(query, [machineId, limit]);
    return result.rows;
  } catch (error) {
    logger.error(`Error getting most active trays: ${error.message}`);
    return [];
  }
}

// Clean up stale tracking on server startup
// This handles cases where server crashed or was forcefully terminated
async function cleanupStaleDowntimeTracking() {
  try {
    logger.info('No stale tracking cleanup needed - using last_status_change for both uptime/downtime');
    return 0;
  } catch (error) {
    logger.error(`Error in cleanup: ${error.message}`);
    return 0;
  }
}

/**
 * Store detailed tray information
 */
async function upsertTrayDetailData(machineId, trayData) {
  const query = `
    INSERT INTO tray_details (
      machine_id, tray_number, shelf_number, side, height, 
      segment, weight, tray_state, host_id, last_queried
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (machine_id, tray_number) 
    DO UPDATE SET 
      shelf_number = EXCLUDED.shelf_number,
      side = EXCLUDED.side,
      height = EXCLUDED.height,
      segment = EXCLUDED.segment,
      weight = EXCLUDED.weight,
      tray_state = EXCLUDED.tray_state,
      host_id = EXCLUDED.host_id,
      last_queried = EXCLUDED.last_queried,
      updated_at = CURRENT_TIMESTAMP
  `;
  
  const values = [
    machineId,
    trayData.trayNumber,
    trayData.shelf,
    trayData.side,
    trayData.height,
    trayData.segment,
    trayData.weight,
    trayData.state,
    trayData.hostId,
    new Date()
  ];
  
  try {
    await pool.query(query, values);
    logger.debug(`Stored tray detail for ${machineId}: Tray ${trayData.trayNumber}`);
  } catch (error) {
    logger.error(`Failed to store tray detail for ${machineId}:`, error);
    throw error;
  }
}

/**
 * Get all tray details for a machine
 */
async function getAllTrayDetails(machineId) {
  const query = `
    SELECT * FROM tray_details 
    WHERE machine_id = $1 
    ORDER BY tray_number
  `;
  
  try {
    const result = await pool.query(query, [machineId]);
    return result.rows;
  } catch (error) {
    logger.error(`Failed to get tray details for ${machineId}:`, error);
    throw error;
  }
}

/**
 * Store tray scan history
 */
async function recordTrayScan(machineId, scanResult) {
  const query = `
    INSERT INTO tray_scan_history (
      machine_id, scan_id, total_trays, successful_queries, 
      failed_queries, scan_duration_ms, started_at, completed_at, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `;
  
  const values = [
    machineId,
    `scan_${Date.now()}`,
    scanResult.totalTrays,
    scanResult.scannedTrays,
    scanResult.totalTrays - scanResult.scannedTrays,
    scanResult.duration,
    new Date(Date.now() - scanResult.duration),
    new Date(),
    'completed'
  ];
  
  try {
    await pool.query(query, values);
  } catch (error) {
    logger.error(`Failed to record tray scan for ${machineId}:`, error);
  }
}

module.exports = {
  pool,
  initializeDatabase,
  upsertMachineStatus,
  getAllMachineStatuses,
  getMachineStatus,
  checkDatabaseHealth,
  closeDatabase,
  upsertTrayData,
  getTrayDataByMachine,
  getTrayDataByMachines,
  logSessionChange,
  getSessionStats,
  getAllMachinesSessionStats,
  getActiveMachineIds,
  markMachinesInactive,
  markMachinesActive,
  recordTrayArrival,
  recordTrayDeparture,
  getTrayVisitCount,
  getTrayVisitStats,
  getLastKnownTrayStates,
  closeAllOpenSessions,
  cleanupStaleDowntimeTracking,
  getMostActiveTrays,
  upsertTrayDetailData,
  getAllTrayDetails,
  recordTrayScan,
  logger
};
