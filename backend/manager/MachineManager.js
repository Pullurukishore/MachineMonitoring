const C2000UDPClient = require('../clients/C2000UDPClient');
const C2000TCPClient = require('../clients/C2000TCPClient');
const C3000Client = require('../clients/C3000Client');
const {
  upsertMachineStatus,
  upsertTrayData,
  recordTrayArrival,
  recordTrayDeparture,
  getTrayVisitStats,
  getLastKnownTrayStates,
  logErrorChange,
  logger
} = require('../db/database');

// Machine status constants
const MACHINE_STATUS = {
  UNKNOWN: 'UNKNOWN',        // Initial state, never polled
  RUNNING: 'RUNNING',        // Machine is operational
  UNREACHABLE: 'UNREACHABLE', // Network/connection issues
  ERROR: 'ERROR'             // Machine responded but has errors
};

class MachineManager {
  constructor() {
    this.machines = new Map();
    this.pollingInterval = null;
    this.pollingIntervalMs = 20000; // 20 seconds as specified
    this.isPolling = false;

    // Performance monitoring
    this.pollingStats = {
      totalCycles: 0,
      averageResponseTime: 0,
      lastCycleTime: 0,
      successRate: 0
    };

    // Tray state tracking (to detect arrivals/departures)
    this.trayStates = new Map(); // machineId -> { trayNumber, lastSeen }

    // Error state tracking (to detect error code changes)
    this.errorStates = new Map(); // machineId -> errorCode
  }

  /**
   * Add a machine to be monitored
   */
  addMachine(machineId, machineType, ip, port, serialNumber = null) {
    try {
      let client;
      let fallbackClient = null;

      if (machineType === 'C2000') {
        // Use UDP ONLY - TCP is not enabled on this C2000 machine
        // Confirmed working in Hercules on UDP port 2003
        client = new C2000UDPClient(ip, port || 2003);
        fallbackClient = null; // No fallback needed - UDP works
        logger.info(`C2000 ${machineId} - Using UDP port ${port || 2003} (TCP not available)`);
      } else if (machineType === 'C3000') {
        // For C3000, port parameter is for HTTP, UDP will use default 2003
        client = new C3000Client(ip, port || 80, 2003);
      } else {
        throw new Error(`Unsupported machine type: ${machineType}`);
      }

      this.machines.set(machineId, {
        id: machineId,
        type: machineType,
        ip: ip,
        port: port || (machineType === 'C2000' ? 2003 : 80),
        serialNumber: serialNumber,
        client: client,
        fallbackClient: fallbackClient, // For C2000 TCP->UDP fallback
        lastStatus: MACHINE_STATUS.UNKNOWN,
        lastUpdated: null,
        consecutiveErrors: 0,
        totalPolls: 0,
        successfulPolls: 0,
        // Circuit breaker pattern
        circuitState: 'CLOSED', // CLOSED, OPEN, HALF_OPEN
        lastFailureTime: null,
        circuitOpenUntil: null,
        // Adaptive polling
        currentInterval: this.pollingIntervalMs,
        lastSuccessTime: null
      });

      logger.info(`Added machine ${machineId} (${machineType}) at ${ip}:${port || (machineType === 'C2000' ? 2003 : 80)}`);
      return true;
    } catch (error) {
      logger.error(`Error adding machine ${machineId}:`, error);
      return false;
    }
  }

  /**
   * Remove a machine from monitoring
   */
  removeMachine(machineId) {
    if (this.machines.has(machineId)) {
      this.machines.delete(machineId);
      logger.info(`Removed machine ${machineId} from monitoring`);
      return true;
    }
    return false;
  }

  /**
   * Initialize tray states from database (restore state after server restart)
   */
  async initializeTrayStates() {
    try {
      const trayStates = await getLastKnownTrayStates();

      for (const state of trayStates) {
        this.trayStates.set(state.machine_id, {
          trayNumber: parseInt(state.tray_number),
          lastSeen: new Date(state.last_seen)
        });
      }

      if (trayStates.length > 0) {
        logger.info(`✅ Restored tray states for ${trayStates.length} machine(s) from database`);
        trayStates.forEach(state => {
          logger.info(`   └─ ${state.machine_id}: Tray #${state.tray_number} (last seen: ${new Date(state.last_seen).toLocaleString()})`);
        });
      } else {
        logger.info('No active tray states to restore');
      }
    } catch (error) {
      logger.error(`Error initializing tray states: ${error.message}`);
    }
  }

  /**
   * Get all machines
   */
  getAllMachines() {
    return Array.from(this.machines.values()).map(machine => ({
      id: machine.id,
      type: machine.type,
      ip: machine.ip,
      port: machine.port,
      serialNumber: machine.serialNumber,
      lastStatus: machine.lastStatus,
      lastUpdated: machine.lastUpdated,
      consecutiveErrors: machine.consecutiveErrors,
      totalPolls: machine.totalPolls,
      successfulPolls: machine.successfulPolls,
      successRate: machine.totalPolls > 0 ? (machine.successfulPolls / machine.totalPolls * 100).toFixed(2) : 0
    }));
  }

  /**
   * Get machine by ID
   */
  getMachine(machineId) {
    return this.machines.get(machineId);
  }

  /**
   * Check if machine circuit breaker allows polling
   */
  shouldPollMachine(machine) {
    const now = Date.now();

    // Circuit breaker logic
    if (machine.circuitState === 'OPEN') {
      if (now < machine.circuitOpenUntil) {
        return false; // Circuit still open
      } else {
        machine.circuitState = 'HALF_OPEN';
        logger.debug(`Circuit breaker for ${machine.id} moving to HALF_OPEN`);
      }
    }

    return true;
  }

  /**
   * Update circuit breaker state based on poll result
   */
  updateCircuitBreaker(machine, success) {
    const now = Date.now();

    if (success) {
      machine.circuitState = 'CLOSED';
      machine.lastSuccessTime = now;
      machine.circuitOpenUntil = null;
    } else {
      machine.lastFailureTime = now;

      // Open circuit after 5 consecutive failures
      if (machine.consecutiveErrors >= 5) {
        machine.circuitState = 'OPEN';
        machine.circuitOpenUntil = now + (60000); // Open for 1 minute
        logger.warn(`Circuit breaker OPENED for ${machine.id} - too many failures`);
      }
    }
  }

  /**
   * Poll a single machine for status
   */
  async pollMachine(machineId) {
    const machine = this.machines.get(machineId);
    if (!machine) {
      logger.error(`Machine ${machineId} not found for polling`);
      return null;
    }

    // Check circuit breaker
    if (!this.shouldPollMachine(machine)) {
      logger.debug(`Skipping ${machineId} - circuit breaker OPEN`);
      return {
        machineId,
        status: machine.lastStatus,
        responseTime: null,
        consecutiveErrors: machine.consecutiveErrors,
        skipped: true
      };
    }

    try {
      logger.debug(`Polling machine ${machineId} (${machine.type}) at ${machine.ip}:${machine.port}`);

      const startTime = Date.now();

      // Get status and detailed data from client
      let result = await machine.client.getStatus();

      // C2000 uses UDP only (no fallback needed)
      // TCP/IP is not enabled on the C2000 machine

      const responseTime = Date.now() - startTime;

      // Update machine statistics
      machine.totalPolls++;
      machine.lastUpdated = new Date();

      // Extract status and data from result
      const status = result.status || result; // Support both new {status, data} and old string format
      const clientData = result.data || null;

      // Map client status to machine status constants
      // CRITICAL FIX: Don't convert ERROR to UNREACHABLE - they are different!
      // ERROR = Machine responded but has errors (e.g., safety device triggered, machine fault)
      // UNREACHABLE = Cannot connect to machine (network/communication issue)
      let finalStatus = status;

      if (finalStatus === MACHINE_STATUS.RUNNING) {
        machine.successfulPolls++;
        machine.consecutiveErrors = 0;
        this.updateCircuitBreaker(machine, true);
        logger.debug(`Machine ${machineId} status: ${finalStatus} (${responseTime}ms)${clientData ? ` - Tray: ${clientData.current_tray}, Error: ${clientData.error_code}` : ''}`);
      } else if (finalStatus === MACHINE_STATUS.ERROR) {
        // Machine is reachable but has an error condition
        machine.consecutiveErrors++;
        this.updateCircuitBreaker(machine, false);
        logger.warn(`Machine ${machineId} has ERROR condition (consecutive: ${machine.consecutiveErrors})${clientData ? ` - Error Code: ${clientData.error_code}` : ''}`);
      } else {
        // UNREACHABLE or UNKNOWN
        machine.consecutiveErrors++;
        this.updateCircuitBreaker(machine, false);
        logger.warn(`Machine ${machineId} status: ${finalStatus} (consecutive: ${machine.consecutiveErrors})`);
      }

      machine.lastStatus = finalStatus;

      // Update database with real protocol data
      // FIXED: Pass ALL extended CGI fields from C3000HTTPClient to database
      const detailedData = {
        // Basic fields
        currentTray: clientData?.current_tray || 0,
        trayPosition: clientData?.tray_position || 0,
        trayDepth: clientData?.tray_depth || 0,
        quantity: clientData?.quantity || 0,
        errorCode: finalStatus === MACHINE_STATUS.UNREACHABLE ? 'CONN' :
          finalStatus === MACHINE_STATUS.ERROR ? (clientData?.error_code || 'ERR') :
            (clientData?.error_code || '0000'),
        accessOpeningActive: finalStatus === MACHINE_STATUS.UNREACHABLE ? false : (clientData?.access_opening_active !== false),
        unitRunning: finalStatus === MACHINE_STATUS.UNREACHABLE ? false : (clientData?.unit_running !== false),
        safetyDeviceOk: finalStatus === MACHINE_STATUS.UNREACHABLE ? false : (clientData?.safety_device_ok !== false),
        e1BufferAccess: clientData?.e1_buffer_access || false,
        e2BufferAccess: clientData?.e2_buffer_access || false,
        protocolUsed: clientData?.protocol_used || (machine.type === 'C2000' ? 'T3/UDP' : 'CGI/HTTP'),
        responseTimeMs: responseTime,
        consecutiveFailures: machine.consecutiveErrors,
        lastSuccessfulPoll: finalStatus === MACHINE_STATUS.RUNNING ? new Date() : null,

        // EXTENDED CGI FIELDS (from C3000 GetDoorStatus v1.24) - CRITICAL FIX
        tray_pos_flag: clientData?.tray_pos_flag,
        cur_tray_lift: clientData?.cur_tray_lift,
        cur_tray_upper: clientData?.cur_tray_upper,
        active_hi: clientData?.active_hi,
        opening_busy: clientData?.opening_busy,
        cur_level: clientData?.cur_level,
        cur_level_lower: clientData?.cur_level_lower,
        cur_level_upper: clientData?.cur_level_upper,
        automatic_mode: clientData?.automatic_mode,
        robot_access: clientData?.robot_access,
        lift_position: clientData?.lift_position,
        sliding_door_status: clientData?.sliding_door_status,
        unknown_tray: clientData?.unknown_tray,
        status_msg: clientData?.status_msg,
        mask_number: clientData?.mask_number,
        button1: clientData?.button1,
        button2: clientData?.button2,
        retry_msg: clientData?.retry_msg,
        abort_msg: clientData?.abort_msg,
        current_weight: clientData?.current_weight || 0,
        tray_height: clientData?.tray_height || 0,
        total_trays: clientData?.total_trays || 0  // Machine capacity (C3000 only)
      };

      // Fire-and-forget DB writes for better performance (don't wait)
      upsertMachineStatus(machineId, machine.type, machine.ip, machine.port, finalStatus, detailedData, machine.serialNumber)
        .catch(error => logger.error(`DB error for ${machineId}:`, error));

      // Store tray data if available (fire-and-forget)
      if (clientData && clientData.current_tray) {
        const trayNumber = clientData.current_tray;
        const height = clientData.tray_height || 0;
        const weight = clientData.current_weight || 0;
        const maxTrays = clientData.total_trays || 1000; // Default to 1000 if not provided

        if (this.isValidTrayNumber(trayNumber, maxTrays)) {
          upsertTrayData(machineId, trayNumber, height, weight)
            .then(() => logger.debug(`Stored tray data for ${machineId}: Tray ${trayNumber}, Height: ${height}, Weight: ${weight}`))
            .catch(error => logger.error(`Failed to store tray data for ${machineId}:`, error));
        } else {
          logger.warn(`Skipping invalid tray number for ${machineId}: ${trayNumber} (raw: ${clientData._raw_tray || 'N/A'})`);
        }
      }

      // Track tray arrivals and departures (fire-and-forget)
      this.trackTrayStateChange(machineId, clientData)
        .catch(error => logger.error(`Failed to track tray state for ${machineId}:`, error));

      // Track error code changes for error history (fire-and-forget)
      this.trackErrorStateChange(machineId, detailedData.errorCode)
        .catch(error => logger.error(`Failed to track error state for ${machineId}:`, error));

      return {
        machineId,
        status: finalStatus,
        responseTime,
        consecutiveErrors: machine.consecutiveErrors
      };

    } catch (error) {
      machine.consecutiveErrors++;
      machine.totalPolls++;

      // Determine if this is a connection issue or machine error
      const isConnectionError = error.message.includes('ECONNREFUSED') ||
        error.message.includes('ETIMEDOUT') ||
        error.message.includes('ENOTFOUND') ||
        error.message.includes('ENETUNREACH') ||
        error.message.includes('timeout') ||
        error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEDOUT';

      const status = isConnectionError ? MACHINE_STATUS.UNREACHABLE : MACHINE_STATUS.ERROR;
      machine.lastStatus = status;
      machine.lastUpdated = new Date();

      logger.error(`${status === 'UNREACHABLE' ? 'Connection failed' : 'Machine error'} for ${machineId}:`, error);

      // Still update database with error status
      // CRITICAL: Clear all operational data when UNREACHABLE to avoid showing stale/fake data
      try {
        const errorData = {
          // Basic fields - clear all
          currentTray: 0,
          trayPosition: 0,
          trayDepth: 0,
          quantity: 0,
          errorCode: isConnectionError ? 'CONN' : 'MACH',
          accessOpeningActive: false,
          unitRunning: false,
          safetyDeviceOk: true, // Don't show false safety when just unreachable
          e1BufferAccess: false,
          e2BufferAccess: false,
          protocolUsed: status,
          responseTimeMs: 0,
          consecutiveFailures: machine.consecutiveErrors,

          // Extended CGI fields - clear all to null (no data available)
          total_trays: 0,  // Clear total_trays when machine is unreachable
          tray_pos_flag: null,
          cur_tray_lift: null,
          cur_tray_upper: null,
          active_hi: null,
          opening_busy: null,
          cur_level: null,
          cur_level_lower: null,
          cur_level_upper: null,
          automatic_mode: null,
          robot_access: null,
          lift_position: null,
          sliding_door_status: null,
          unknown_tray: null,
          status_msg: null,
          mask_number: null,
          button1: null,
          button2: null,
          retry_msg: null,
          abort_msg: null,
          current_weight: 0,
          tray_height: 0,
          opening_msg: 0,
          machine_msg: 0
        };
        await upsertMachineStatus(machineId, machine.type, machine.ip, machine.port, status, errorData, machine.serialNumber);
      } catch (dbError) {
        logger.error(`Database error for machine ${machineId}:`, dbError);
      }

      return {
        machineId,
        status,
        responseTime: null,
        consecutiveErrors: machine.consecutiveErrors,
        error: error.message
      };
    }
  }

  /**
   * Poll all machines
   */
  async pollAllMachines() {
    if (this.machines.size === 0) {
      logger.warn('No machines configured for polling');
      return [];
    }

    logger.info(`Polling ${this.machines.size} machines...`);
    const startTime = Date.now();

    // Poll all machines in parallel for better performance
    const pollPromises = Array.from(this.machines.keys()).map(machineId =>
      this.pollMachine(machineId)
    );

    try {
      const results = await Promise.allSettled(pollPromises);
      const totalTime = Date.now() - startTime;

      // Process results
      const pollResults = results.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value;
        } else {
          const machineId = Array.from(this.machines.keys())[index];
          logger.error(`Failed to poll machine ${machineId}:`, result.reason);
          const machine = this.machines.get(machineId);
          const errorMsg = result.reason?.message || 'Unknown error';
          const isConnectionError = errorMsg.includes('ECONNREFUSED') ||
            errorMsg.includes('ETIMEDOUT') ||
            errorMsg.includes('ENOTFOUND') ||
            errorMsg.includes('timeout');

          return {
            machineId,
            status: isConnectionError ? MACHINE_STATUS.UNREACHABLE : MACHINE_STATUS.ERROR,
            responseTime: null,
            consecutiveErrors: machine?.consecutiveErrors || 0,
            error: errorMsg
          };
        }
      });

      // Log summary
      const successful = pollResults.filter(r => r.status === MACHINE_STATUS.RUNNING).length;
      const unreachable = pollResults.filter(r => r.status === MACHINE_STATUS.UNREACHABLE).length;
      const errors = pollResults.filter(r => r.status === MACHINE_STATUS.ERROR).length;

      logger.info(`Polling completed: ${successful} running, ${unreachable} unreachable, ${errors} errors (${totalTime}ms total)`);

      return pollResults;

    } catch (error) {
      logger.error('Error during polling cycle:', error);
      return [];
    }
  }

  /**
   * Start automatic polling with immediate first poll
   */
  async startPolling() {
    if (this.isPolling) {
      logger.warn('Polling is already running');
      return false;
    }

    logger.info(`Starting automatic polling every ${this.pollingIntervalMs / 1000} seconds`);
    this.isPolling = true;

    // Immediate first poll for instant feedback
    logger.info('Executing immediate initial poll...');
    try {
      const initialResults = await this.pollAllMachines();
      const successCount = initialResults.filter(r => r.status === MACHINE_STATUS.RUNNING).length;
      logger.info(`Initial poll completed: ${successCount}/${initialResults.length} machines running`);
    } catch (error) {
      logger.error('Initial poll failed:', error);
    }

    // Set up interval for subsequent polls
    this.pollingInterval = setInterval(async () => {
      try {
        await this.pollAllMachines();
      } catch (error) {
        logger.error('Polling cycle error:', error);
      }
    }, this.pollingIntervalMs);

    return true;
  }

  /**
   * Stop automatic polling
   */
  stopPolling() {
    if (!this.isPolling) {
      logger.warn('Polling is not running');
      return false;
    }

    logger.info('Stopping automatic polling');
    this.isPolling = false;

    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }

    return true;
  }

  /**
   * Test connections to all machines
   */
  async testAllConnections() {
    logger.info('Testing connections to all machines...');

    const testPromises = Array.from(this.machines.entries()).map(async ([machineId, machine]) => {
      try {
        const isConnected = await machine.client.testConnection();
        return {
          machineId,
          type: machine.type,
          ip: machine.ip,
          port: machine.port,
          connected: isConnected
        };
      } catch (error) {
        logger.error(`Connection test failed for ${machineId}:`, error);
        return {
          machineId,
          type: machine.type,
          ip: machine.ip,
          port: machine.port,
          connected: false,
          error: error.message
        };
      }
    });

    const results = await Promise.allSettled(testPromises);
    const testResults = results.map(result =>
      result.status === 'fulfilled' ? result.value : { connected: false, error: 'Test failed' }
    );

    const connected = testResults.filter(r => r.connected).length;
    const total = testResults.length;

    logger.info(`Connection test completed: ${connected}/${total} machines reachable`);

    return testResults;
  }

  /**
   * Get polling status
   */
  getPollingStatus() {
    return {
      isPolling: this.isPolling,
      intervalMs: this.pollingIntervalMs,
      machineCount: this.machines.size,
      nextPollIn: this.isPolling && this.pollingInterval ?
        this.pollingIntervalMs - (Date.now() % this.pollingIntervalMs) : null
    };
  }

  /**
   * Set polling interval
   */
  setPollingInterval(intervalMs) {
    if (intervalMs < 1000) {
      logger.error('Polling interval must be at least 1000ms');
      return false;
    }

    const wasPolling = this.isPolling;
    if (wasPolling) {
      this.stopPolling();
    }

    this.pollingIntervalMs = intervalMs;
    logger.info(`Polling interval set to ${intervalMs}ms`);

    if (wasPolling) {
      this.startPolling();
    }

    return true;
  }

  /**
   * Check if a tray number is valid (not a sentinel value)
   * @param {number} trayNumber - The tray number to validate
   * @param {number} maxTrays - Maximum allowed tray number (default: 200)
   * @returns {boolean} True if the tray number is valid
   */
  isValidTrayNumber(trayNumber, maxTrays = 200) {
    if (typeof trayNumber !== 'number' || !Number.isInteger(trayNumber)) {
      return false;
    }

    // Must be positive and within reasonable bounds (1-200)
    if (trayNumber <= 0 || trayNumber > 200) {
      return false;
    }

    // Check for sentinel values (values with MSB set or near standard sentinels)
    if ((trayNumber & 0x80000000) !== 0) {
      return false; // MSB is set (standard sentinel pattern)
    }

    // Check for values near standard sentinels (0x80000000 ± 1000)
    if (trayNumber >= 2147482648 && trayNumber <= 2147484648) {
      return false;
    }

    // Check against machine capacity if provided
    if (maxTrays > 0 && trayNumber > maxTrays) {
      return false;
    }

    return true;
  }

  /**
   * Check if total tray capacity is valid
   * @param {number} capacity - The total tray capacity to validate
   * @returns {boolean} True if the capacity is valid
   */
  isValidTrayCapacity(capacity) {
    if (typeof capacity !== 'number' || !Number.isInteger(capacity)) {
      return false;
    }

    // Capacity must be positive and within reasonable bounds (1-500)
    if (capacity <= 0 || capacity > 500) {
      return false;
    }

    // Check for sentinel values (same as tray numbers)
    if ((capacity & 0x80000000) !== 0) {
      return false;
    }

    if (capacity >= 2147482648 && capacity <= 2147484648) {
      return false;
    }

    return true;
  }

  /**
   * Check if tray height is valid
   * @param {number} height - Tray height in mm
   * @returns {boolean} True if height is valid
   */
  isValidTrayHeight(height) {
    if (typeof height !== 'number') {
      return false;
    }

    // Height in mm (0-5000mm = 5m max)
    // Allow 0 for empty/unknown height
    if (height < 0 || height > 5000) {
      return false;
    }

    // Check for sentinel values
    if ((height & 0x80000000) !== 0) {
      return false;
    }

    return true;
  }

  /**
   * Check if tray weight is valid
   * @param {number} weight - Tray weight in kg
   * @returns {boolean} True if weight is valid
   */
  isValidTrayWeight(weight) {
    if (typeof weight !== 'number') {
      return false;
    }

    // Weight in kg (0-1000kg max)
    // Allow 0 for empty/unknown weight
    if (weight < 0 || weight > 1000) {
      return false;
    }

    // Check for sentinel values
    if ((weight & 0x80000000) !== 0) {
      return false;
    }

    return true;
  }

  /**
   * Track tray state changes (arrivals and departures)
   * Detects when a tray enters or leaves the access opening
   */
  async trackTrayStateChange(machineId, clientData) {
    if (!clientData) return;

    const currentTray = clientData.current_tray || 0;
    const trayHeight = clientData.tray_height || 0;
    const previousState = this.trayStates.get(machineId);

    // Case 1: Tray arrived (no tray before, tray present now)
    if (currentTray > 0 && (!previousState || previousState.trayNumber === 0)) {
      logger.info(`📥 Tray ARRIVAL detected: Machine=${machineId}, Tray #${currentTray}, Height=${trayHeight}`);
      await recordTrayArrival(machineId, currentTray, trayHeight);

      // Get and log visit statistics
      const stats = await getTrayVisitStats(machineId, currentTray);
      logger.info(`   └─ Visit stats: Today=${stats.today_visits}, All-time=${stats.all_time_visits}`);

      this.trayStates.set(machineId, {
        trayNumber: currentTray,
        lastSeen: new Date()
      });
    }
    // Case 2: Tray departed (tray was present, now gone)
    else if (currentTray === 0 && previousState && previousState.trayNumber > 0) {
      logger.info(`📤 Tray DEPARTURE detected: Machine=${machineId}, Tray #${previousState.trayNumber}`);
      await recordTrayDeparture(machineId, previousState.trayNumber);

      this.trayStates.set(machineId, {
        trayNumber: 0,
        lastSeen: new Date()
      });
    }
    // Case 3: Tray changed (different tray number)
    else if (currentTray > 0 && previousState && previousState.trayNumber > 0 && currentTray !== previousState.trayNumber) {
      logger.info(`🔄 Tray CHANGE detected: Machine=${machineId}, Old=#${previousState.trayNumber}, New=#${currentTray}`);

      // Record departure of old tray
      await recordTrayDeparture(machineId, previousState.trayNumber);

      // Record arrival of new tray
      await recordTrayArrival(machineId, currentTray, trayHeight);

      // Get and log visit statistics for new tray
      const stats = await getTrayVisitStats(machineId, currentTray);
      logger.info(`   └─ New tray stats: Today=${stats.today_visits}, All-time=${stats.all_time_visits}`);

      this.trayStates.set(machineId, {
        trayNumber: currentTray,
        lastSeen: new Date()
      });
    }
    // Case 4: Same tray still present (update last seen)
    else if (currentTray > 0 && previousState && previousState.trayNumber === currentTray) {
      this.trayStates.set(machineId, {
        trayNumber: currentTray,
        lastSeen: new Date()
      });
    }
    // Case 5: No tray before, no tray now (no change)
    else if (currentTray === 0 && (!previousState || previousState.trayNumber === 0)) {
      // No change, do nothing
    }
  }

  /**
   * Track error state changes
   * Detects when error codes change and logs to error_history table
   */
  async trackErrorStateChange(machineId, newErrorCode) {
    const previousErrorCode = this.errorStates.get(machineId);

    // Normalize error codes
    const normalizedNew = newErrorCode || '0000';
    const normalizedOld = previousErrorCode || '0000';

    // Only log if error code actually changed
    if (normalizedNew !== normalizedOld) {
      logger.info(`⚠️ Error code change for ${machineId}: ${normalizedOld} -> ${normalizedNew}`);

      // Log the error change to the database
      await logErrorChange(machineId, normalizedNew, normalizedOld);

      // Update tracked state
      this.errorStates.set(machineId, normalizedNew);
    }
  }
}

module.exports = { MachineManager, MACHINE_STATUS };

