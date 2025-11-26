const { logger } = require('../db/database');

class C3000HTTPClient {
  constructor(ip, port = 80) {
    this.ip = ip;
    this.port = port;
    this.timeout = 5000; // 5 second timeout for general requests
    this.cgiTimeout = 2000; // 2 second timeout for CGI reads (faster fail)
    this.baseUrl = `http://${ip}:${port}`;
  }

  /**
   * Write a value to CGI interface using writeVal.exe
   * Based on C3000 CGI Interface v1.24 documentation (Page 14)
   */
  async writeCGIValue(address, value, format = 'u') {
    try {
      const url = `${this.baseUrl}/cgi-bin/writeVal.exe?PDP,,${address},${format}+${value}`;
      logger.debug(`C3000 ${this.ip} - Writing CGI value: ${address} = ${value}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.error(`C3000 ${this.ip} - Failed to write ${address}: HTTP ${response.status}`);
        return false;
      }
      
      const result = await response.text();
      logger.debug(`C3000 ${this.ip} - Write confirmed: ${result}`);
      return true;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error writing CGI value: ${error.message}`);
      return false;
    }
  }

  /**
   * Get machine status using proper CGI GetDoorStatus command (0x0002)
   * Based on C3000 CGI Interface v1.24 documentation
   * Returns object with status and detailed data
   */
  async getStatus() {
    try {
      // Quick connectivity check first (1 second timeout)
      const isReachable = await this.quickConnectivityCheck();
      if (!isReachable) {
        logger.debug(`C3000 ${this.ip}:${this.port} - Quick check failed, machine unreachable`);
        return { status: 'UNREACHABLE', data: null };
      }
      
      // Try to get detailed status from CGI using OPTIMIZED batch reading
      const detailedData = await this.getDetailedCGIStatusOptimized();
      
      if (detailedData) {
        // C3000 ERROR DETECTION - COMPLETE Implementation (Documentation v1.24)
        // Check ALL C3000 error types including critical system errors
        
        // SENTINEL VALUES: PLC uses sentinel values to indicate "NO DATA/NOT APPLICABLE" - NOT AN ERROR!
        const SENTINEL_DWORD = 0x80000000; // 2147483648 for 32-bit values
        const SENTINEL_WORD = 0x8000;      // 32768 for 16-bit values
        
        // FIXED: Use range-based sentinel detection to catch all sentinel variants
        const isSentinelValue = (val, is32bit = true) => {
          if (val === null || val === undefined) return true;
          if (val === 0) return true;
          
          if (is32bit) {
            // For 32-bit values: check if in sentinel range (0x80000000 ± 256)
            // Covers: 0x7FFFFF00 to 0x80000100 (2147483392 to 2147483904)
            // This is the "no data" marker used by Kardex (2147483648 = 0x80000000)
            if (val >= 0x7FFFFF00 && val <= 0x80000100) return true;
          } else {
            // For 16-bit values: check if in sentinel range (0x8000 ± 16)
            // Covers: 0x7FF0 to 0x8010 (32752 to 32784)
            // This is the "no data" marker used by Kardex (32768 = 0x8000)
            if (val >= 0x7FF0 && val <= 0x8010) return true;
          }
          
          return false;
        };
        
        // 1. CRITICAL SYSTEM ERRORS (65528-65535) - HIGHEST PRIORITY
        const isCriticalSystemError = detailedData.machine_msg >= 65528 && detailedData.machine_msg <= 65535;
        const isServiceMode = detailedData.machine_msg === 65535; // 0xFFFF
        const isFireAlarm = detailedData.machine_msg === 65530;   // 0xFFFA
        const isStandbyMode = detailedData.machine_msg === 65533; // 0xFFFD
        const noCGIInterface = detailedData.machine_msg === 65528; // 0xFFF8
        const hostFunctionBusy = detailedData.machine_msg === 65529; // 0xFFF9
        
        // 2. MACHINE-LEVEL ERRORS (Non-zero, non-sentinel MachineMsg)
        // FIXED: Use proper 32-bit sentinel check with tolerance
        const hasMachineError = !isSentinelValue(detailedData.machine_msg, true) && 
                                !isCriticalSystemError && 
                                detailedData.machine_msg > 0;
        
        // 3. OPENING-LEVEL ERRORS (Non-zero, non-sentinel OpeningMsg)
        // FIXED: Use proper 32-bit sentinel check with tolerance
        const hasOpeningError = !isSentinelValue(detailedData.opening_msg, true) && 
                                detailedData.opening_msg > 0;
        
        // 4. OPERATIONAL ERRORS
        // MachineBusy=1 is NOT an error - it means machine is working (normal during tray retrieval)
        // OpeningBusy=1 is NOT an error - it means machine is working (retrieving/storing tray)
        // TrayPosFlag=0 is only an error if tray exists but is not positioned correctly
        const hasValidTray = detailedData.current_tray > 0 && !isSentinelValue(detailedData.current_tray);
        const trayNotPositioned = (hasValidTray && detailedData.tray_pos_flag === 0);
        const hasUnknownTray = detailedData.unknown_tray === 1;
        
        // DEBUG: Log COMPLETE error detection (All C3000 Error Types)
        logger.info(`C3000 ${this.ip} - COMPLETE C3000 ERROR DETECTION:`);
        
        // Critical System Errors
        if (isCriticalSystemError) {
          logger.warn(`  🚨 CRITICAL SYSTEM ERROR: MachineMsg=${detailedData.machine_msg}`);
          if (isServiceMode) logger.warn(`     → SERVICE MODE (65535) - Machine in service!`);
          if (isFireAlarm) logger.warn(`     → FIRE ALARM (65530) - Emergency!`);
          if (isStandbyMode) logger.warn(`     → STANDBY MODE (65533) - Machine in standby!`);
          if (noCGIInterface) logger.warn(`     → NO CGI INTERFACE (65528) - CGI disabled!`);
          if (hostFunctionBusy) logger.warn(`     → HOST FUNCTION BUSY (65529) - Host busy!`);
        } else {
          logger.info(`  → System Status: OK (MachineMsg=${detailedData.machine_msg})`);
        }
        
        // Other Error Types
        logger.info(`  → Machine Error: ${hasMachineError ? '[ERROR!]' : '[OK]'} (MachineMsg=${detailedData.machine_msg})`);
        logger.info(`  → Opening Error: ${hasOpeningError ? '[ERROR!]' : '[OK]'} (OpeningMsg=${detailedData.opening_msg})`);
        logger.info(`  → Machine Busy: ${detailedData.unit_running ? '[IDLE]' : '[WORKING]'} (MachineBusy=${detailedData.unit_running ? 0 : 1}) - Normal operation`);
        logger.info(`  → Opening Busy: ${detailedData.opening_busy === 1 ? '[WORKING]' : '[IDLE]'} (OpeningBusy=${detailedData.opening_busy}) - Normal operation`);
        logger.info(`  → Tray Position: ${trayNotPositioned ? '[ERROR - Tray not positioned!]' : '[OK]'} (Current=${detailedData.current_tray}, TrayPosFlag=${detailedData.tray_pos_flag})`);
        logger.info(`  → Unknown Tray: ${hasUnknownTray ? '[UNKNOWN!]' : '[OK]'} (UnknownTray=${detailedData.unknown_tray})`);
        
        // Determine status based on C3000 documentation priority (CORRECTED)
        // MachineBusy and OpeningBusy are NOT errors - they indicate normal work in progress
        
        // Error 2101 = Emergency Stop / Safety Circuit Error (Kardex error code)
        const isError2101 = detailedData.opening_msg === 2101;
        
        let status = 'RUNNING';
        if (isCriticalSystemError || hasMachineError || hasOpeningError || trayNotPositioned || hasUnknownTray) {
          status = 'ERROR';
          logger.warn(`C3000 ${this.ip} - ⚠️ ERROR DETECTED ⚠️`);
          
          // Provide specific error message for error 2101 (Emergency Stop)
          if (isError2101) {
            logger.warn(`  → EMERGENCY STOP ERROR (2101) - Safety circuit interrupted or E-Stop pressed`);
          }
          
          logger.warn(`  → ErrorCode: ${detailedData.error_code} (OpeningMsg=${detailedData.opening_msg}, MachineMsg=${detailedData.machine_msg})`);
          logger.warn(`  → StatusMsg: ${detailedData.status_msg}`);
          logger.warn(`  → Unit Running: ${detailedData.unit_running}`);
          logger.warn(`  → Opening Busy: ${detailedData.opening_busy}, TrayPosFlag: ${detailedData.tray_pos_flag}`);
        } else {
          logger.debug(`C3000 ${this.ip} - Status: RUNNING (no errors detected)`);
        }
        
        return { status, data: detailedData };
      }
      
      // Fallback to simple status check
      logger.debug(`C3000 ${this.ip}:${this.port} - Detailed CGI failed, trying simple check`);
      const simpleStatus = await this.getStatusFallback();
      return { status: simpleStatus, data: null };
      
    } catch (error) {
      if (error.name === 'AbortError') {
        logger.warn(`C3000 ${this.ip}:${this.port} - Request timeout`);
      } else {
        logger.error(`C3000 ${this.ip}:${this.port} - HTTP request failed:`, error.message);
      }
      return { status: 'UNREACHABLE', data: null };
    }
  }
  
  /**
   * Quick connectivity check with short timeout (1 second)
   * Tries to connect to the root path to verify machine is reachable
   */
  async quickConnectivityCheck() {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1000); // 1 second timeout
      
      const response = await fetch(`${this.baseUrl}/`, {
        method: 'HEAD', // HEAD request is faster than GET
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      return true; // Any response means machine is reachable
      
    } catch (error) {
      return false; // Connection failed or timeout
    }
  }
  
  /**
   * Send CGI command to DB904.DBW2 and validate response from DB904.DBD4
   * Based on C3000 CGI Interface v1.24 specification (Pages 33-35)
   */
  async sendCGICommand(commandCode, commandName = 'Unknown') {
    try {
      const url = `${this.baseUrl}/cgi-bin/writeVal.exe?PDP,,DB904.DBW2,u+${commandCode}`;
      logger.info(`C3000 ${this.ip} - Sending CGI command 0x${commandCode.toString(16).padStart(4, '0')} (${commandName}) to DBW2`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.error(`C3000 ${this.ip} - Failed to send command 0x${commandCode.toString(16)}: HTTP ${response.status}`);
        return null;
      }
      
      // Wait for PLC to process command (DBW2 should become 0 when done)
      // According to manual: "The control defines this CMD-value back to 0. After this process, the OUT-parameters are valid."
      let cmdValue = commandCode;
      let attempts = 0;
      const maxAttempts = 20; // Max 2 seconds (20 * 100ms)
      
      while (cmdValue !== 0 && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100));
        cmdValue = await this.readCGIValue('DB904.DBW2', 'u');
        attempts++;
        
        if (cmdValue === 0) {
          logger.info(`C3000 ${this.ip} - Command processed by PLC (DBW2=0 after ${attempts * 100}ms)`);
          break;
        }
      }
      
      if (cmdValue !== 0) {
        logger.warn(`C3000 ${this.ip} - Command may still be processing (DBW2=${cmdValue} after ${attempts * 100}ms)`);
      }
      
      // Read response code from DBD4
      const responseCode = await this.readCGIValue('DB904.DBD4', 'u');
      if (responseCode === null) {
        logger.error(`C3000 ${this.ip} - No response from DBD4 after command`);
        return null;
      }
      
      logger.info(`C3000 ${this.ip} - Command response: 0x${responseCode.toString(16).padStart(8, '0')} (${responseCode})`);
      return responseCode;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error sending CGI command: ${error.message}`);
      return null;
    }
  }
  
  /**
   * Validate CGI command response code according to manual specifications
   * Returns { success: boolean, error: string }
   */
  validateCommandResponse(responseCode, expectedCommand) {
    const expectedSuccess = (expectedCommand << 16); // e.g., 0x0002 << 16 = 0x00020000
    
    if (responseCode === expectedSuccess) {
      return { success: true, error: null };
    }
    
    // Check for command-specific errors (upper 16 bits match command)
    const commandPart = (responseCode >> 16) & 0xFFFF;
    const errorPart = responseCode & 0xFFFF;
    
    if (commandPart === expectedCommand) {
      // Command-specific error
      return { 
        success: false, 
        error: `Command error 0x${errorPart.toString(16)}: ${this.getCommandErrorDescription(errorPart)}` 
      };
    }
    
    // Global error codes (0xFFF8 - 0xFFFF)
    if (errorPart >= 0xFFF8 && errorPart <= 0xFFFF) {
      return { 
        success: false, 
        error: `System error 0x${errorPart.toString(16)}: ${this.getGlobalErrorDescription(errorPart)}` 
      };
    }
    
    return { success: false, error: `Unknown response code 0x${responseCode.toString(16)}` };
  }
  
  /**
   * Get description for command-specific error codes
   */
  getCommandErrorDescription(errorCode) {
    const errors = {
      0x0001: 'HI (Host ID) invalid',
      0x0007: 'LevelLower invalid',
      0x0008: 'LevelUpper invalid',
      0x000D: 'Other tray in opening',
      0x001A: 'Invalid tray number',
      0x0020: 'Tray on level 0 is unknown'
    };
    return errors[errorCode] || `Error code ${errorCode}`;
  }
  
  /**
   * Get description for global error codes (manual page 33-34)
   */
  getGlobalErrorDescription(errorCode) {
    const errors = {
      0xFFF8: 'No CGI interface available',
      0xFFF9: 'Host function is busy',
      0xFFFA: 'Fire alarm active',
      0xFFFB: 'Not in host menu',
      0xFFFC: 'Unknown command',
      0xFFFD: 'Standby mode',
      0xFFFE: 'Function not possible',
      0xFFFF: 'SERVICE mode active'
    };
    return errors[errorCode] || `Unknown error ${errorCode}`;
  }
  
  /**
   * Create OrderValues list for batch reading (Manual page 16-17)
   * This creates a list of variables to be read in one request
   */
  async createOrderValuesList(listName, addresses) {
    try {
      // Build OrderValues URL: OrderValues.exe?listname+dummy+buffersize+TAG1+TAG2+...
      let url = `${this.baseUrl}/cgi-bin/OrderValues.exe?${listName}+dummy+2000`;
      
      // Add each address as a TAG
      for (const addr of addresses) {
        const tag = `+PDP,,${addr.address},${addr.format}`;
        url += tag;
      }
      
      logger.debug(`C3000 ${this.ip} - Creating OrderValues list: ${listName}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.error(`C3000 ${this.ip} - OrderValues failed: HTTP ${response.status}`);
        return false;
      }
      
      const result = await response.text();
      if (result.includes('Done')) {
        logger.debug(`C3000 ${this.ip} - OrderValues list created successfully`);
        return true;
      }
      
      return false;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error creating OrderValues list: ${error.message}`);
      return false;
    }
  }
  
  /**
   * Read all values from OrderValues list in ONE request (Manual page 17-18)
   * This is 9x faster than individual readVal requests
   */
  async readFileList(listName) {
    try {
      const url = `${this.baseUrl}/cgi-bin/ReadFile.exe?${listName}`;
      
      logger.debug(`C3000 ${this.ip} - Reading OrderValues list: ${listName}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.error(`C3000 ${this.ip} - ReadFile failed: HTTP ${response.status}`);
        return null;
      }
      
      const result = await response.text();
      return this.parseReadFileResponse(result);
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error reading file list: ${error.message}`);
      return null;
    }
  }
  
  /**
   * Parse ReadFile response to extract values
   * Format: PDP,,DB904.DBW114,u=1\nPDP,,DB904.DBD116,u=5\n...
   */
  parseReadFileResponse(response) {
    try {
      const values = {};
      const lines = response.split('\n');
      
      for (const line of lines) {
        if (line.includes('=')) {
          // Extract address and value: PDP,,DB904.DBW114,u=1
          const match = line.match(/DB904\.(\w+),\w+=(.+)/);
          if (match) {
            const address = match[1]; // e.g., "DBW114"
            const value = parseInt(match[2].trim());
            if (!isNaN(value)) {
              values[address] = value;
              logger.debug(`C3000 ${this.ip} - Parsed ${address} = ${value}`);
            }
          }
        }
      }
      
      return values;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error parsing ReadFile response: ${error.message}`);
      return null;
    }
  }
  
  /**
   * Get detailed status using OPTIMIZED batch reading (OrderValues + ReadFile)
   * Based on C3000 documentation pages 16-18
   * 9x faster than individual reads!
   */
  async getDetailedCGIStatusOptimized() {
    try {
      logger.info(`C3000 ${this.ip}:${this.port} - Getting detailed CGI status using BATCH READ optimization`);
      
      // Step 1: Try GetDoorStatus with different HostIDs if needed
      // Try HostID 32769 (0x8001 from PP service - gives FRESH data!)
      // MSB MUST be set (bit 15 = 1) for PLC to accept as valid!
      // 0x8000 = 32768 (opening 0), 0x8001 = 32769 (opening 1), etc.
      const hostIdsToTry = [32769, 32768, 32770, 32771];
      let responseCode = null;
      let validation = null;
      
      for (const hostId of hostIdsToTry) {
        // Set HostID with MSB=1 (required for PLC to accept as valid)
        await this.writeCGIValue('DB904.DBW100', hostId, 'u');
        logger.debug(`C3000 ${this.ip} - Set HostID (DBW100) = ${hostId}`);
        
        // Send GetDoorStatus command to trigger PLC to update DB904 values
        // This is REQUIRED to get fresh data - without it, you read stale cached values
        responseCode = await this.sendCGICommand(0x0002, 'GetDoorStatus');
        
        if (responseCode === null) {
          logger.debug(`C3000 ${this.ip} - GetDoorStatus command failed with HostID=${hostId}, trying next...`);
          continue; // Try next HostID
        }
        
        // Validate response
        validation = this.validateCommandResponse(responseCode, 0x0002);
        
        if (validation.success) {
          logger.info(`C3000 ${this.ip} - ✅ GetDoorStatus successful with HostID=${hostId}`);
          break; // Success! Exit loop
        }
        
        // Check if error is "Invalid HI" (0x0001) - try next HostID
        const errorCode = responseCode & 0xFFFF;
        if (errorCode === 0x0001) {
          logger.debug(`C3000 ${this.ip} - HostID=${hostId} invalid (error 0x0001), trying next...`);
          continue; // Try next HostID
        } else {
          // Different error - stop trying
          logger.warn(`C3000 ${this.ip} - GetDoorStatus failed with error: ${validation.error}`);
          
          // Check if this is a critical system error (SERVICE MODE, FIRE ALARM, etc.)
          // These errors mean the machine cannot respond properly, so return error immediately
          if (errorCode >= 65528 && errorCode <= 65535) {
            logger.error(`C3000 ${this.ip} - Critical system error detected: ${errorCode} (0x${errorCode.toString(16).toUpperCase()})`);
            
            // Return error data (status will be determined by getStatus() method)
            return {
              error_code: String(errorCode).padStart(4, '0'),
              machine_msg: errorCode,
              opening_msg: 0,
              current_tray: 0,
              unit_running: false,
              safety_device_ok: false,
              access_opening_active: false,
              protocol_used: 'CGI/HTTP-Error'
            };
          }
          break;
        }
      }
      
      // Check if we succeeded with any HostID
      if (!validation || !validation.success) {
        logger.warn(`C3000 ${this.ip} - GetDoorStatus failed with all HostIDs, falling back to individual reads`);
        return await this.getDetailedCGIStatus(); // Fallback
      }
      
      logger.info(`C3000 ${this.ip} - ✅ GetDoorStatus command successful, reading output parameters in BATCH...`);
      
      // Step 3: Create OrderValues list (define what to read)
      const listName = 'DoorStatus';
      const addressList = [
        { address: 'DB904.DBW114', format: 'u' },  // MachineBusy
        { address: 'DB904.DBD542', format: 'u' },  // CurTrayLower (actual current tray in lower level)
        { address: 'DB904.DBD102', format: 'u' },  // OpeningMsg
        { address: 'DB904.DBD106', format: 'u' },  // MachineMsg
        { address: 'DB904.DBW120', format: 'u' },  // TrayPosFlag
        { address: 'DB904.DBW634', format: 'u' },  // AutomaticMode
        { address: 'DB904.DBW620', format: 'u' },  // OpeningBusy
        { address: 'DB904.DBD736', format: 'u' },  // LiftPosition
        { address: 'DB904.DBD658', format: 'u' },  // StatusMSG
        { address: 'DB904.DBD142', format: 'u' },  // NumTrays (total tray capacity)
      ];
      
      const listCreated = await this.createOrderValuesList(listName, addressList);
      if (!listCreated) {
        logger.warn(`C3000 ${this.ip} - OrderValues list creation failed, falling back to individual reads`);
        return await this.getDetailedCGIStatus(); // Fallback
      }
      
      // Step 4: Read ALL values in ONE request!
      const allValues = await this.readFileList(listName);
      if (!allValues) {
        logger.warn(`C3000 ${this.ip} - Batch read failed, falling back to individual reads`);
        return await this.getDetailedCGIStatus(); // Fallback
      }
      
      logger.info(`C3000 ${this.ip} - ✅ BATCH READ successful! Got ${Object.keys(allValues).length} values in 1 request`);
      
      // Step 5: Parse batch results
      // NOTE: PLC uses MSB=0 for INVALID data, MSB=1 for VALID data (C3000 CGI v1.24 Page 19)
      // Sentinel value 0x80000000 (2147483648) = "valid zero" (no data)
      // For 32-bit: Check if MSB is 0 OR if value is sentinel
      // For 16-bit: 0x8000 (32768) is sentinel
      const SENTINEL_DWORD = 0x80000000;  // 2147483648 for 32-bit values (DBD)
      const SENTINEL_WORD = 0x8000;        // 32768 for 16-bit values (DBW)
      
      const isSentinelOrInvalid = (val, is32bit = true) => {
        if (val === null || val === undefined) return true;
        
        // Per C3000 CGI Documentation v1.24:
        // MSB (Most Significant Bit) indicates validity:
        // - MSB = 1 (bit set): Variable is VALID
        // - MSB = 0 (bit not set): Variable is INVALID (no data)
        // The actual value is in the lower bits (0-30 for 32-bit, 0-14 for 16-bit)
        
        if (is32bit) {
          // For 32-bit values: Check if bit 31 is NOT set = invalid
          // Valid values have bit 31 set: 0x80000000 to 0xFFFFFFFF
          if ((val & 0x80000000) === 0) return true;  // MSB not set = invalid
        } else {
          // For 16-bit values: Check if bit 15 is NOT set = invalid
          // Valid values have bit 15 set: 0x8000 to 0xFFFF
          if ((val & 0x8000) === 0) return true;  // MSB not set = invalid
        }
        
        return false;
      };
      
      const normalizeValue = (val, is32bit = true) => {
        // Convert sentinel/invalid values to 0 for cleaner data
        if (isSentinelOrInvalid(val, is32bit)) return 0;
        
        // Extract actual value from lower bits (strip MSB validity bit)
        if (is32bit) {
          return val & 0x7FFFFFFF;  // Mask out bit 31, keep bits 0-30
        } else {
          return val & 0x7FFF;      // Mask out bit 15, keep bits 0-14
        }
      };
      
      const fields = {
        // CORRECTED: Based on C3000 CGI Documentation v1.24
        // Normalize 32-bit DWORD values (DBD)
        current_tray: normalizeValue(allValues.DBD542, true),
        error_code: '0000',
        // Normalize 16-bit WORD values (DBW)
        unit_running: (normalizeValue(allValues.DBW114, false)) === 0,  // 0 = running
        safety_device_ok: true,
        access_opening_active: true,
        protocol_used: 'CGI/HTTP-Batch',
        
        // C3000 Status Fields (with proper 16-bit/32-bit normalization)
        tray_pos_flag: normalizeValue(allValues.DBW120, false),
        automatic_mode: normalizeValue(allValues.DBW634, false),
        opening_busy: normalizeValue(allValues.DBW620, false),
        lift_position: normalizeValue(allValues.DBD736, true) / 10,  // Convert to mm
        status_msg: String(normalizeValue(allValues.DBD658, true)).padStart(4, '0'),
        opening_msg: normalizeValue(allValues.DBD102, true),
        machine_msg: normalizeValue(allValues.DBD106, true),
        unknown_tray: 0,
        cur_tray_lift: 0,
        active_hi: 0,
        cur_level: 0,
        machine_busy_raw: allValues.DBW114 || 0,
        // DBD142 (NumTrays) uses MSB validity bit pattern, normalize it
        total_trays: normalizeValue(allValues.DBD142, true),
        // Store raw values for debugging
        _raw_tray: allValues.DBD542,
        _raw_weight: allValues.DBW574 || 0,
        _raw_total_trays: allValues.DBD142,
        _is_sentinel_tray: isSentinelOrInvalid(allValues.DBD542, true)
      };
      
      // Log parsed values with sentinel detection
      logger.info(`C3000 ${this.ip} - MachineBusy (DBW114) = ${fields.machine_busy_raw} (running=${fields.unit_running})`);
      
      // Show raw value if it was a sentinel
      const trayLogMsg = fields._is_sentinel_tray 
        ? `${fields.current_tray} [NO TRAY - raw sentinel: ${fields._raw_tray}]`
        : `${fields.current_tray}${fields.current_tray === 0 ? ' [NO TRAY]' : ' [TRAY PRESENT]'}`;
      logger.info(`C3000 ${this.ip} - CurTrayLower (DBD542) = ${trayLogMsg}`);
      
      logger.info(`C3000 ${this.ip} - OpeningMsg (DBD102) = ${fields.opening_msg}`);
      logger.info(`C3000 ${this.ip} - MachineMsg (DBD106) = ${fields.machine_msg}${fields.machine_msg !== 0 ? ' [MACHINE ERROR]' : ''}`);
      logger.info(`C3000 ${this.ip} - TrayPosFlag (DBW120) = ${fields.tray_pos_flag}${fields.tray_pos_flag === 0 && allValues.DBW120 > 32000 ? ` (raw sentinel: ${allValues.DBW120})` : ''}`);
      logger.info(`C3000 ${this.ip} - AutomaticMode (DBW634) = ${fields.automatic_mode}${fields.automatic_mode === 0 && allValues.DBW634 > 32000 ? ` (raw sentinel: ${allValues.DBW634})` : ''}`);
      logger.info(`C3000 ${this.ip} - OpeningBusy (DBW620) = ${fields.opening_busy}`);
      logger.info(`C3000 ${this.ip} - LiftPosition (DBD736) = ${fields.lift_position} mm`);
      logger.info(`C3000 ${this.ip} - TotalTrays (DBD142) = ${fields.total_trays} (raw: ${fields._raw_total_trays})`);
      
      // Set error codes
      if (fields.machine_msg !== 0) {
        fields.error_code = String(fields.machine_msg).padStart(4, '0');
      } else if (fields.opening_msg !== 0) {
        fields.error_code = String(fields.opening_msg).padStart(4, '0');
      }
      
      // Get tray info if REAL tray present (not sentinel value)
      // Skip TrayInfo command for sentinel values (would cause error 0x1a)
      if (fields.current_tray > 0 && !fields._is_sentinel_tray) {
        logger.info(`C3000 ${this.ip} - Real tray ${fields.current_tray} detected, reading weight & height...`);
        const trayInfo = await this.getTrayInfo(fields.current_tray);
        fields.current_weight = trayInfo.weight;
        fields.tray_height = trayInfo.height;
      } else {
        if (fields._raw_tray > 0) {
          logger.info(`C3000 ${this.ip} - Sentinel tray value detected (${fields._raw_tray}), NO REAL TRAY PRESENT`);
        }
        fields.current_weight = 0;
        fields.tray_height = 0;
      }
      
      // Log summary with sentinel detection
      const trayStatus = fields.current_tray > 0 ? `Tray #${fields.current_tray}` : 'NO TRAY';
      const trayNote = fields._is_sentinel_tray && fields._raw_tray > 0 ? ` (raw=${fields._raw_tray} SENTINEL)` : '';
      const capacityInfo = fields.total_trays > 0 ? `, Capacity=${fields.total_trays} trays` : '';
      logger.info(`C3000 ${this.ip} - 🚀 BATCH READ complete: ${trayStatus}${trayNote}, Weight=${fields.current_weight}kg, Running=${fields.unit_running}, Error=${fields.error_code}${capacityInfo}`);
      
      // Clean up debug fields before returning
      delete fields._raw_tray;
      delete fields._raw_weight;
      delete fields._raw_total_trays;
      delete fields._is_sentinel_tray;
      
      return fields;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Batch read failed: ${error.message}`);
      logger.info(`C3000 ${this.ip} - Falling back to individual reads`);
      return await this.getDetailedCGIStatus(); // Fallback to original method
    }
  }
  
  /**
   * Get detailed status by reading CGI DB904 addresses (INDIVIDUAL READS)
   * Based on C3000 documentation - GetDoorStatus parameters (v1.24)
   * Now uses proper command protocol: send command to DBW2, validate DBD4 response
   * NOTE: Use getDetailedCGIStatusOptimized() for 9x faster batch reading!
   */
  async getDetailedCGIStatus() {
    try {
      logger.info(`C3000 ${this.ip}:${this.port} - Getting detailed CGI status using proper command protocol`);
      
      // Try multiple HostID values if first attempt fails with error 0x0001
      let responseCode = null;
      let validation = null;
      // MSB MUST be set (bit 15 = 1) for PLC to accept as valid!
      // 0x8000 = 32768 (opening 0), 0x8001 = 32769 (opening 1), etc.
      const hostIdsToTry = [32769, 32768, 32770, 32771];
      
      for (const hostId of hostIdsToTry) {
        const hostIdSet = await this.writeCGIValue('DB904.DBW100', hostId, 'u');
        if (hostIdSet) {
          logger.debug(`C3000 ${this.ip} - ✅ Set HostID (DBW100) = ${hostId}`);
        } else {
          logger.warn(`C3000 ${this.ip} - ⚠️ Failed to set HostID=${hostId}, trying command anyway...`);
        }
        
        // Step 1: Send GetDoorStatus command (0x0002) to DBW2
        responseCode = await this.sendCGICommand(0x0002, 'GetDoorStatus');
        
        if (responseCode === null) {
          logger.warn(`C3000 ${this.ip} - Failed to send GetDoorStatus command with HostID=${hostId}`);
          continue; // Try next HostID
        }
        
        // Step 2: Validate response from DBD4
        validation = this.validateCommandResponse(responseCode, 0x0002);
        
        if (validation.success) {
          logger.info(`C3000 ${this.ip} - ✅ GetDoorStatus successful with HostID=${hostId}`);
          break; // Success! Exit loop
        }
        
        // Check if error is "Invalid HI" (0x0001) - try next HostID
        const errorCode = responseCode & 0xFFFF;
        if (errorCode === 0x0001) {
          logger.warn(`C3000 ${this.ip} - HostID=${hostId} invalid (error 0x0001), trying next HostID...`);
          continue; // Try next HostID
        } else {
          // Different error - check if critical system error
          logger.error(`C3000 ${this.ip} - GetDoorStatus failed with error: ${validation.error}`);
          
          // Return error data for critical system errors instead of null
          if (errorCode >= 65528 && errorCode <= 65535) {
            logger.error(`C3000 ${this.ip} - Critical system error in fallback: ${errorCode}`);
            return {
              error_code: String(errorCode).padStart(4, '0'),
              machine_msg: errorCode,
              opening_msg: 0,
              current_tray: 0,
              unit_running: false,
              safety_device_ok: false,
              access_opening_active: false,
              protocol_used: 'CGI/HTTP-Fallback-Error'
            };
          }
          return null;
        }
      }
      
      // Check final result after trying all HostIDs
      if (!validation || !validation.success) {
        logger.error(`C3000 ${this.ip} - GetDoorStatus failed with all HostIDs (0, 1, 2)`);
        return null;
      }
      
      logger.info(`C3000 ${this.ip} - ✅ GetDoorStatus command successful, reading output parameters individually...`);
      
      // Step 3: Read output parameters (now valid after successful command)
      const fields = {
        // CORRECTED: Based on C3000 CGI Documentation v1.24
        current_tray: 0,              // CurTrayLower (DBD542) - actual tray in lower level
        error_code: '0000',           // Will be set from MachineMsg/OpeningMsg priority
        unit_running: true,           // MachineBusy (DBW114): 0=running, 1=busy
        safety_device_ok: true,       // Based on error analysis
        access_opening_active: true,  // Based on error analysis
        protocol_used: 'CGI/HTTP',
        
        // C3000 Status Fields (Official Documentation)
        tray_pos_flag: 0,             // TrayPosFlag (DBW120): 1=positioned, 0=not positioned or no tray
        automatic_mode: 0,            // AutomaticMode (DBW634): 1=auto, 0=manual
        opening_busy: 0,              // OpeningBusy (DBW620): 1=busy, 0=idle
        lift_position: 0,             // LiftPosition (DBD736): in 1/10mm
        status_msg: '0000',           // StatusMSG (DBD658): 4-digit status
        opening_msg: 0,               // OpeningMsg (DBD102): 4-digit opening error
        machine_msg: 0,               // MachineMsg (DBD106): 4-digit machine error
        unknown_tray: 0,              // UnknownTray (DBW648): 1=unknown tray
        cur_tray_lift: 0,             // CurTrayLift (DBD614): tray on lift
        active_hi: 0,                 // ActiveHI (DBW618): active host ID
        cur_level: 0                  // CurLevel (DBD622): current level
      };
      
      let successfulReads = 0;
      const totalFields = 9; // Essential fields only
      
      // === CRITICAL FIELDS (Must have) ===
      
      // Read MachineBusy (DBW114) - STORE RAW VALUE FOR ERROR DETECTION
      const machineBusy = await this.readCGIValue('DB904.DBW114', 'u');
      if (machineBusy !== null) {
        // Store raw value for error detection logic
        fields.machine_busy_raw = machineBusy;
        fields.unit_running = machineBusy === 0; // 0 = not busy = running
        successfulReads++;
        logger.info(`C3000 ${this.ip} - MachineBusy (DBW114) = ${machineBusy} (running=${fields.unit_running}) ${machineBusy === 1 ? '[MACHINE ERROR!]' : ''}`);
      } else {
        logger.warn(`C3000 ${this.ip} - ⚠️ FAILED to read MachineBusy (DBW114) - CGI read returned null!`);
      }
      
      // Read CurTrayLower (DBD542) - actual current tray in lower level
      const curTray = await this.readCGIValue('DB904.DBD542', 'u');
      if (curTray !== null) {
        fields.current_tray = curTray;
        successfulReads++;
        logger.info(`C3000 ${this.ip} - CurTrayLower (DBD542) = ${curTray}${curTray === 0 ? ' [NO TRAY]' : ' [TRAY PRESENT]'}`);
      } else {
        logger.warn(`C3000 ${this.ip} - ⚠️ FAILED to read CurTrayLower (DBD542) - CGI read returned null!`);
      }  
      
      // Read OpeningMsg (DBD102) - 4-digit opening-specific message
      const openingMsg = await this.readCGIValue('DB904.DBD102', 'u');
      if (openingMsg !== null) {
        fields.opening_msg = openingMsg;
        if (openingMsg !== 0 && !fields.error_code) {
          fields.error_code = String(openingMsg).padStart(4, '0');
        }
        successfulReads++;
        logger.info(`C3000 ${this.ip} - OpeningMsg (DBD102) = ${openingMsg}`);
      }
      
      // Read MachineMsg (DBD106) - 4-digit machine-level message (HIGHER PRIORITY)
      const machineMsg = await this.readCGIValue('DB904.DBD106', 'u');
      if (machineMsg !== null) {
        fields.machine_msg = machineMsg;
        // MachineMsg overrides OpeningMsg if set (higher priority per documentation)
        if (machineMsg !== 0) {
          fields.error_code = String(machineMsg).padStart(4, '0');
        }
        successfulReads++;
        logger.info(`C3000 ${this.ip} - MachineMsg (DBD106) = ${machineMsg}${machineMsg !== 0 ? ' [MACHINE ERROR]' : ''}`);
      }
      
      // === ESSENTIAL DASHBOARD FIELDS ===
      
      // TrayPosFlag (DBW120) - Tray correctly positioned (CRITICAL FOR TRAY REMOVAL)
      const trayPosFlag = await this.readCGIValue('DB904.DBW120', 'u');
      if (trayPosFlag !== null) {
        fields.tray_pos_flag = trayPosFlag;
        successfulReads++;
        logger.info(`C3000 ${this.ip} - TrayPosFlag (DBW120) = ${trayPosFlag} (${trayPosFlag === 1 ? 'positioned' : 'not positioned'})`);
      }
      
      // AutomaticMode (DBW634)
      const automaticMode = await this.readCGIValue('DB904.DBW634', 'u');
      if (automaticMode !== null) {
        fields.automatic_mode = automaticMode;
        successfulReads++;
        logger.info(`C3000 ${this.ip} - AutomaticMode (DBW634) = ${automaticMode} (${automaticMode === 1 ? 'automatic' : 'manual'})`);
      }
      
      // OpeningBusy (DBW620)
      const openingBusy = await this.readCGIValue('DB904.DBW620', 'u');
      if (openingBusy !== null) {
        fields.opening_busy = openingBusy;
        successfulReads++;
        logger.info(`C3000 ${this.ip} - OpeningBusy (DBW620) = ${openingBusy} (${openingBusy === 1 ? 'busy' : 'idle'})`);
      }
      
      // LiftPosition (DBD736) - in 1/10 mm
      const liftPosition = await this.readCGIValue('DB904.DBD736', 'u');
      if (liftPosition !== null) {
        fields.lift_position = liftPosition / 10; // Convert to mm
        successfulReads++;
        logger.info(`C3000 ${this.ip} - LiftPosition (DBD736) = ${liftPosition} (${fields.lift_position} mm)`);
      }
      
      // StatusMSG (DBD658) - 4-digit status
      const statusMsg = await this.readCGIValue('DB904.DBD658', 'u');
      if (statusMsg !== null) {
        fields.status_msg = String(statusMsg).padStart(4, '0');
        successfulReads++;
        logger.info(`C3000 ${this.ip} - StatusMSG (DBD658) = ${fields.status_msg}`);
      }
      
      // === CONDITIONAL: TRAY INFO (Weight & Height - Only if tray present) ===
      if (fields.current_tray && fields.current_tray > 0) {
        logger.info(`C3000 ${this.ip} - Tray ${fields.current_tray} detected, reading weight & height...`);
        const trayInfo = await this.getTrayInfo(fields.current_tray);
        fields.current_weight = trayInfo.weight;
        fields.tray_height = trayInfo.height;
        logger.info(`C3000 ${this.ip} - ✅ TrayInfo: Tray #${fields.current_tray}, Weight=${trayInfo.weight}kg, Height=${trayInfo.height}mm`);
      } else {
        logger.debug(`C3000 ${this.ip} - No tray present (current_tray=${fields.current_tray}), skipping weight/height read`);
        fields.current_weight = 0; // No tray present
        fields.tray_height = 0;
      }
      
      // === VALIDATION ===
      
      if (successfulReads === 0) {
        logger.error(`C3000 ${this.ip} - NO CGI VALUES READ - Machine may not support CGI interface`);
        return null;
      }
      
      // === SET SAFE DEFAULTS ONLY FOR NULL VALUES ===
      // This preserves actual read values (including 0) while providing fallbacks
      
      // Set defaults only for fields that couldn't be read
      if (fields.current_tray === null) fields.current_tray = 0;
      if (fields.tray_pos_flag === null) fields.tray_pos_flag = 0;
      if (fields.automatic_mode === null) fields.automatic_mode = 0;
      if (fields.opening_busy === null) fields.opening_busy = 0;
      if (fields.lift_position === null) fields.lift_position = 0;
      if (fields.status_msg === null) fields.status_msg = '0000';
      if (fields.opening_msg === null) fields.opening_msg = 0;
      if (fields.machine_msg === null) fields.machine_msg = 0;
      
      // Set unit_running based on MachineBusy (CRITICAL)
      if (fields.unit_running === null) {
        if (machineBusy !== null) {
          fields.unit_running = machineBusy === 0; // 0 = not busy = running
        } else {
          fields.unit_running = true; // Default only if we can't read MachineBusy
          logger.warn(`C3000 ${this.ip} - MachineBusy not available, defaulting to running=true`);
        }
      }
      
      // Set error_code based on priority: MachineMsg > OpeningMsg
      if (fields.error_code === null) {
        if (fields.machine_msg && fields.machine_msg !== 0) {
          fields.error_code = String(fields.machine_msg).padStart(4, '0');
        } else if (fields.opening_msg && fields.opening_msg !== 0) {
          fields.error_code = String(fields.opening_msg).padStart(4, '0');
        } else {
          fields.error_code = '0000';
        }
      }
      
      // Set safety flags based on error analysis
      if (fields.safety_device_ok === null) {
        fields.safety_device_ok = fields.error_code === '0000' && fields.unit_running;
      }
      if (fields.access_opening_active === null) {
        fields.access_opening_active = fields.error_code === '0000';
      }
      
      logger.info(`C3000 ${this.ip} - ESSENTIAL DATA: Tray=${fields.current_tray}, Weight=${fields.current_weight}kg, Running=${fields.unit_running}, Error=${fields.error_code}, TrayPos=${fields.tray_pos_flag}, AutoMode=${fields.automatic_mode}, Lift=${fields.lift_position}mm, SuccessfulReads=${successfulReads}/${totalFields}`);
      
      return fields;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Failed to read detailed CGI status:`, error.message);
      return null;
    }
  }
  
  /**
   * Get tray info (weight and height) using TrayInfo command (0x0011)
   * Based on C3000 manual v1.24 - proper command protocol
   * Returns { weight: kg, height: mm } for a specific tray number
   */
  async getTrayInfo(trayNumber) {
    try {
      logger.info(`C3000 ${this.ip} - Getting TrayInfo for tray ${trayNumber} using command 0x0011`);
      
      // Try multiple HostID values if first attempt fails with error 0x0001
      let responseCode = null;
      let validation = null;
      // NOTE: TrayInfo (0x0011) - Try 32769 (0x8001) first for consistency with GetDoorStatus,
      // then fallback to 0 if it fails. This matches the HostID pattern used in GetDoorStatus.
      const hostIdsToTry = [32769, 0, 1, 2];
      let commandSuccessful = false;
      
      for (const hostId of hostIdsToTry) {
        if (hostId !== 0) {
          const hostIdSet = await this.writeCGIValue('DB904.DBW100', hostId, 'u');
          if (hostIdSet) {
            logger.debug(`C3000 ${this.ip} - Set HostID (DBW100) = ${hostId} for TrayInfo`);
          }
        }
        
        // Set TrayRequest parameter (DBD560) with MSB encoding
        // Per C3000 documentation: MSB must be set (bit 31 = 1) for valid input
        const trayRequestValue = 0x80000000 | trayNumber;  // Set MSB + tray number
        const traySet = await this.writeCGIValue('DB904.DBD560', trayRequestValue, 'u');
        if (traySet) {
          logger.debug(`C3000 ${this.ip} - Set TrayRequest (DBD560) = ${trayRequestValue} (tray ${trayNumber})`);
        }
        
        // Send TrayInfo command (0x0011) - manual specifies this should be used
        responseCode = await this.sendCGICommand(0x0011, 'TrayInfo');
        
        if (responseCode === null) {
          logger.warn(`C3000 ${this.ip} - TrayInfo command not sent with HostID=${hostId}`);
          continue;
        }
        
        validation = this.validateCommandResponse(responseCode, 0x0011);
        if (validation.success) {
          logger.info(`C3000 ${this.ip} - TrayInfo command successful with HostID=${hostId}`);
          commandSuccessful = true;
          break;
        }
        
        // Check if error is "Invalid HI" (0x0001) - try next HostID
        const errorCode = responseCode & 0xFFFF;
        if (errorCode === 0x0001) {
          logger.warn(`C3000 ${this.ip} - TrayInfo HostID=${hostId} invalid (error 0x0001), trying next...`);
          continue;
        } else {
          logger.warn(`C3000 ${this.ip} - TrayInfo command failed: ${validation.error}, trying direct read`);
          break; // Different error, don't retry
        }
      }
      
      if (!commandSuccessful) {
        logger.warn(`C3000 ${this.ip} - TrayInfo command failed with all HostIDs, trying direct read`);
      }
      
      // Read weight and height registers
      // TrayWeight (DBW574) - in Kg
      // TrayHeight (DBW572) - in steps of 25mm
      
      const weightUrl = `${this.baseUrl}/cgi-bin/readVal.exe?PDP,,DB904.DBW574,u`;
      const heightUrl = `${this.baseUrl}/cgi-bin/readVal.exe?PDP,,DB904.DBW572,u`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      // Read weight
      const weightResponse = await fetch(weightUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      let weight = 0;
      if (weightResponse.ok) {
        const weightText = await weightResponse.text();
        const rawWeight = parseInt(weightText.trim()) || 0;
        logger.debug(`C3000 ${this.ip} - Raw weight value (DBW574): ${rawWeight}`);
        // Check if MSB is set (indicates valid data with 15-bit value)
        if ((rawWeight & 0x8000) !== 0) {
          weight = rawWeight & 0x7FFF;  // MSB set = valid, extract lower 15 bits
          logger.debug(`C3000 ${this.ip} - Weight extracted from MSB format: ${weight}kg`);
        } else if (rawWeight >= 0 && rawWeight < 1000) {
          // Some machines don't use MSB encoding, accept direct values 0-999kg
          // Note: 0 is valid (empty tray), but sentinel values like 32768+ are rejected
          weight = rawWeight;
          logger.debug(`C3000 ${this.ip} - Weight accepted as direct value: ${weight}kg`);
        } else {
          weight = 0;  // Invalid or sentinel value (e.g., 32768, 65535)
          logger.debug(`C3000 ${this.ip} - Weight rejected (invalid/sentinel): ${rawWeight}`);
        }
      }
      
      // Read height
      const heightResponse = await fetch(heightUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      let height = 0;
      if (heightResponse.ok) {
        const heightText = await heightResponse.text();
        const rawHeight = parseInt(heightText.trim()) || 0;
        logger.debug(`C3000 ${this.ip} - Raw height value (DBW572): ${rawHeight}`);
        // Check if MSB is set (indicates valid data with 15-bit value)
        let heightSteps = 0;
        if ((rawHeight & 0x8000) !== 0) {
          heightSteps = rawHeight & 0x7FFF;  // MSB set = valid, extract lower 15 bits
          logger.debug(`C3000 ${this.ip} - Height extracted from MSB format: ${heightSteps} steps`);
        } else if (rawHeight > 0 && rawHeight < 100) {
          // Some machines don't use MSB encoding, accept direct step values < 100
          heightSteps = rawHeight;
          logger.debug(`C3000 ${this.ip} - Height accepted as direct value: ${heightSteps} steps`);
        } else {
          heightSteps = 0;  // Invalid or sentinel value
          logger.debug(`C3000 ${this.ip} - Height rejected (invalid): ${rawHeight}`);
        }
        height = heightSteps * 25; // Convert steps to mm (e.g., 5 = 125mm)
      }
      
      clearTimeout(timeoutId);
      
      return { weight, height };
      
    } catch (error) {
      if (error.name === 'AbortError') {
        logger.debug(`C3000 ${this.ip} - Timeout reading tray info`);
      } else {
        logger.debug(`C3000 ${this.ip} - Error reading tray info: ${error.message}`);
      }
      return { weight: 0, height: 0 };
    }
  }

  /**
   * Read a single CGI value from DB904
   */
  async readCGIValue(address, format) {
    try {
      const url = `${this.baseUrl}/cgi-bin/readVal.exe?PDP,,${address},${format}`;
      logger.debug(`C3000 ${this.ip} - Reading ${address} from ${url}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // Increase to 10 seconds for debugging
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      // DETAILED CGI DEBUGGING
      logger.info(`C3000 ${this.ip} - CGI Response for ${address}:`);
      logger.info(`  → URL: ${url}`);
      logger.info(`  → HTTP Status: ${response.status} ${response.statusText}`);
      logger.info(`  → Headers: ${JSON.stringify(Object.fromEntries(response.headers))}`);
      
      if (!response.ok) {
        logger.error(`C3000 ${this.ip} - ❌ CGI FAILED: HTTP ${response.status} for ${address}`);
        if (response.status === 404) {
          logger.error(`  → CGI interface may be disabled or path incorrect`);
        }
        return null;
      }
      
      const text = await response.text();
      logger.info(`  → Raw Response: "${text}" (length: ${text.length})`);
      
      // Check for C3000 error responses
      if (text.includes('Error') || text.includes('error') || text.includes('FFF')) {
        logger.error(`C3000 ${this.ip} - ❌ CGI ERROR RESPONSE: "${text}"`);
        return null;
      }
      
      const value = parseInt(text.trim());
      
      if (isNaN(value)) {
        logger.error(`C3000 ${this.ip} - ❌ INVALID CGI RESPONSE for ${address}: "${text}"`);
        logger.error(`  → Expected: numeric value, Got: "${text}"`);
        return null;
      }
      
      logger.info(`  → ✅ Parsed Value: ${value}`);
      return value;
      
    } catch (error) {
      if (error.name === 'AbortError') {
        logger.warn(`C3000 ${this.ip} - Timeout reading ${address}`);
      } else {
        logger.warn(`C3000 ${this.ip} - Error reading ${address}: ${error.message}`);
      }
      return null;
    }
  }

  /**
   * Write a single CGI value to DB904
   * Based on C3000 CGI Interface documentation
   */
  async writeCGIValue(address, value, format) {
    try {
      const url = `${this.baseUrl}/cgi-bin/writeVal.exe?PDP,,${address},${format}+${value}`;
      logger.debug(`C3000 ${this.ip} - Writing ${value} to ${address}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.cgiTimeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.warn(`C3000 ${this.ip} - Failed to write to ${address}: HTTP ${response.status}`);
        return false;
      }
      
      logger.debug(`C3000 ${this.ip} - Successfully wrote ${value} to ${address}`);
      return true;
      
    } catch (error) {
      if (error.name === 'AbortError') {
        logger.warn(`C3000 ${this.ip} - Timeout writing to ${address}`);
      } else {
        logger.warn(`C3000 ${this.ip} - Error writing to ${address}: ${error.message}`);
      }
      return false;
    }
  }

  /**
   * Get status using proper CGI GetDoorStatus command (0x0002)
   */
  async getCGIStatus() {
    try {
      // Use proper CGI command format for GetDoorStatus
      const statusUrl = `${this.baseUrl}/cgi-bin/writeVal.exe?PDP,,DB904.DBW2,u+2`;
      
      logger.debug(`C3000 ${this.ip}:${this.port} - Requesting status via CGI GetDoorStatus`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      // First, send the GetDoorStatus command (0x0002)
      const response = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.warn(`C3000 ${this.ip}:${this.port} - CGI command failed: ${response.status}`);
        return 'ERROR';
      }

      // Now read the response from the command
      const responseData = await this.readCGIResponse();
      return this.parseCGIResponse(responseData);
      
    } catch (error) {
      logger.debug(`C3000 ${this.ip}:${this.port} - CGI method failed:`, error.message);
      return 'ERROR';
    }
  }

  /**
   * Fallback method using original status.cgi approach
   */
  async getStatusFallback() {
    try {
      // Try the status.cgi endpoint as fallback
      const statusUrl = `${this.baseUrl}/cgi-bin/status.cgi`;
      
      logger.debug(`C3000 ${this.ip}:${this.port} - Requesting status from ${statusUrl}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/html,text/plain,*/*'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        logger.warn(`C3000 ${this.ip}:${this.port} - HTTP ${response.status}: ${response.statusText}`);
        return 'UNREACHABLE';
      }
      
      const responseText = await response.text();
      logger.debug(`C3000 ${this.ip}:${this.port} - Response: ${responseText.substring(0, 200)}...`);
      
      return this.parseStatusResponse(responseText);
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Fallback method failed:`, error.message);
      return 'UNREACHABLE';
    }
  }

  /**
   * Read CGI response using readVal command
   */
  async readCGIResponse() {
    try {
      // Read the response parameter (DBD4) to get command result
      const responseUrl = `${this.baseUrl}/cgi-bin/readVal.exe?PDP,,DB904.DBD4,u`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(responseUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        return null;
      }
      
      const responseText = await response.text();
      return responseText.trim();
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Failed to read CGI response:`, error.message);
      return null;
    }
  }

  /**
   * Parse CGI response according to C3000 documentation
   */
  parseCGIResponse(responseData) {
    try {
      if (!responseData) {
        return 'ERROR';
      }

      const responseCode = parseInt(responseData);
      
      // Parse response codes according to documentation
      switch (responseCode) {
        case 0x00020000: // 131072 - successful, no error
          return 'RUNNING';
        case 0x00020001: // 131073 - HI invalid
        case 0x00020007: // 131079 - LevelLower invalid  
        case 0x00020008: // 131080 - LevelUpper invalid
          return 'ERROR';
        case 0x0002FFF8: // 196600 - no CGI interface available
        case 0x0002FFF9: // 196601 - Host function busy
        case 0x0002FFFA: // 196602 - fire alarm
        case 0x0002FFFB: // 196603 - not in host menu
        case 0x0002FFFC: // 196604 - unknown command
        case 0x0002FFFD: // 196605 - standby mode
        case 0x0002FFFE: // 196606 - function not possible
        case 0x0002FFFF: // 196607 - service mode
          return 'ERROR';
        default:
          // Unknown response code - don't assume success
          logger.warn(`C3000 ${this.ip} - Unknown CGI response code: 0x${responseCode.toString(16)} (${responseCode})`);
          return 'ERROR';
      }
      
    } catch (error) {
      logger.error('Error parsing C3000 CGI response:', error);
      return 'ERROR';
    }
  }

  /**
   * Parse fallback CGI response to extract machine status
   * Based on customer screenshots showing web interface with status information
   */
  parseStatusResponse(responseText) {
    try {
      const text = responseText.toLowerCase();
      
      // Look for error indicators FIRST (highest priority)
      if (text.includes('error') || text.includes('fault') || text.includes('alarm')) {
        return 'ERROR';
      }
      
      // Look for stopped/offline indicators
      if (text.includes('stopped') || text.includes('offline') || text.includes('inactive')) {
        return 'ERROR';
      }
      
      // Look for explicit running indicators
      if (text.includes('running') || text.includes('active') || text.includes('operational')) {
        return 'RUNNING';
      }
      
      // Based on customer screenshots showing "Hello - Hello" status
      if (text.includes('hello') && text.includes('hello')) {
        return 'RUNNING';
      }
      
      // Check for status fields from customer screenshots
      // Looking for tray, position, depth, quantity fields which indicate active operation
      const hasStatusFields = text.includes('tray') || text.includes('position') || 
                             text.includes('depth') || text.includes('quantity');
      
      if (hasStatusFields) {
        return 'RUNNING';
      }
      
      // If we just get a generic HTTP response without specific indicators, it's not enough
      // This prevents false positives from error pages or generic responses
      logger.warn(`C3000 ${this.ip} - Ambiguous HTTP response (${responseText.length} bytes), no clear status indicators`);
      return 'ERROR';
      
    } catch (error) {
      logger.error('Error parsing C3000 HTTP status response:', error);
      return 'ERROR';
    }
  }

  /**
   * Parse detailed status information from CGI response
   * Extracts T3 protocol fields from the web interface
   */
  parseDetailedStatus(responseText) {
    try {
      const detailedData = {
        tray: 0,
        position: 0,
        depth: 0,
        quantity: 0,
        errorCode: '0000',
        accessOpeningActive: true,
        safetyDeviceOk: true,
        e1BufferAccess: false,
        e2BufferAccess: false,
        protocol: 'HTTP'
      };

      // Extract numerical values from the response
      // Based on customer screenshots showing: Current tray: 5, Position: 4, Depth: 1, Quantity: 80
      const trayMatch = responseText.match(/(?:current\s+)?tray[:\s]+(\d+)/i);
      if (trayMatch) detailedData.tray = parseInt(trayMatch[1]);

      const positionMatch = responseText.match(/position[:\s]+(\d+)/i);
      if (positionMatch) detailedData.position = parseInt(positionMatch[1]);

      const depthMatch = responseText.match(/depth[:\s]+(\d+)/i);
      if (depthMatch) detailedData.depth = parseInt(depthMatch[1]);

      const quantityMatch = responseText.match(/quantity[:\s]+(\d+)/i);
      if (quantityMatch) detailedData.quantity = parseInt(quantityMatch[1]);

      // Check for error codes
      const errorMatch = responseText.match(/error[:\s]+([0-9A-F]{4})/i);
      if (errorMatch) detailedData.errorCode = errorMatch[1];

      // Check safety status
      if (responseText.toLowerCase().includes('safety') && responseText.toLowerCase().includes('ok')) {
        detailedData.safetyDeviceOk = true;
      }

      return detailedData;
    } catch (error) {
      logger.error('Error parsing detailed C3000 HTTP status:', error);
      return {
        tray: 0,
        position: 0,
        depth: 0,
        quantity: 0,
        errorCode: '0000',
        accessOpeningActive: true,
        safetyDeviceOk: true,
        e1BufferAccess: false,
        e2BufferAccess: false,
        protocol: 'HTTP'
      };
    }
  }

  /**
   * Get detailed machine status using multiple CGI parameters
   */
  async getDetailedStatus() {
    try {
      // First execute GetDoorStatus command
      const status = await this.getStatus();
      if (status === 'ERROR') {
        return null;
      }

      // Read detailed parameters according to documentation
      const detailedData = {
        tray: await this.readParameter('DB904.DBD542'), // CurTrayLower
        position: 0, // Not directly available in GetDoorStatus
        depth: 0,    // Not directly available in GetDoorStatus
        quantity: 0, // Not directly available in GetDoorStatus
        errorCode: '0000',
        accessOpeningActive: true,
        safetyDeviceOk: true,
        e1BufferAccess: false,
        e2BufferAccess: false,
        protocol: 'CGI',
        machineBusy: await this.readParameter('DB904.DBW114'), // MachineBusy
        trayPosFlag: await this.readParameter('DB904.DBW120')  // TrayPosFlag
      };

      // Fallback to parsing HTML response if CGI parameters fail
      if (detailedData.tray === 0) {
        const fallbackData = await this.getDetailedStatusFallback();
        if (fallbackData) {
          Object.assign(detailedData, fallbackData);
        }
      }

      return detailedData;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Detailed status request failed:`, error.message);
      return null;
    }
  }

  /**
   * Read a specific parameter using CGI readVal command
   */
  async readParameter(tag) {
    try {
      const url = `${this.baseUrl}/cgi-bin/readVal.exe?PDP,,${tag},u`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        return 0;
      }
      
      const value = await response.text();
      return parseInt(value.trim()) || 0;
      
    } catch (error) {
      logger.debug(`C3000 ${this.ip}:${this.port} - Failed to read parameter ${tag}:`, error.message);
      return 0;
    }
  }

  /**
   * Fallback detailed status using original HTML parsing
   */
  async getDetailedStatusFallback() {
    try {
      const statusUrl = `${this.baseUrl}/cgi-bin/status.cgi`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/html,text/plain,*/*'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        return null;
      }
      
      const responseText = await response.text();
      return this.parseDetailedStatus(responseText);
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Detailed status fallback failed:`, error.message);
      return null;
    }
  }

  /**
   * Alternative endpoint - try root path or other common CGI paths
   */
  async getStatusAlternative() {
    const alternativeUrls = [
      `${this.baseUrl}/`,
      `${this.baseUrl}/status`,
      `${this.baseUrl}/cgi-bin/status`,
      `${this.baseUrl}/cgi/status.cgi`
    ];
    
    for (const url of alternativeUrls) {
      try {
        logger.debug(`C3000 ${this.ip}:${this.port} - Trying alternative URL: ${url}`);
        
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Machine-Monitor/1.0',
            'Accept': 'text/html,text/plain,*/*'
          },
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (response.ok) {
          const responseText = await response.text();
          const status = this.parseStatusResponse(responseText);
          if (status === 'RUNNING') {
            logger.info(`C3000 ${this.ip}:${this.port} - Found working endpoint: ${url}`);
            return status;
          }
        }
        
      } catch (error) {
        // Continue to next URL
        continue;
      }
    }
    
    return 'ERROR';
  }

  /**
   * Get Storage Statistics using StorageStatistic command (0x0013)
   * Based on C3000 CGI Interface v1.24 documentation
   * Returns storage capacity and load data
   */
  async getStorageStatistics() {
    try {
      logger.info(`C3000 ${this.ip} - Getting storage statistics using StorageStatistic command (0x0013)`);
      
      // Step 1: Try different HostIDs for StorageStatistic command
      const hostIdsToTry = [32769, 32768, 32770, 32771]; // 0x8001, 0x8000, 0x8002, 0x8003
      let commandSuccessful = false;
      let responseCode = null;
      let validation = null;
      
      for (const hostId of hostIdsToTry) {
        // Set HostID with MSB=1 (required for PLC to accept as valid)
        await this.writeCGIValue('DB904.DBW100', hostId, 'u');
        logger.debug(`C3000 ${this.ip} - Set HostID (DBW100) = ${hostId} for StorageStatistic`);
        
        // Send StorageStatistic command (0x0013) to trigger PLC to update storage data
        responseCode = await this.sendCGICommand(0x0013, 'StorageStatistic');
        
        if (responseCode === null) {
          logger.debug(`C3000 ${this.ip} - StorageStatistic command failed with HostID=${hostId}, trying next...`);
          continue; // Try next HostID
        }
        
        // Validate response
        validation = this.validateCommandResponse(responseCode, 0x0013);
        
        if (validation.success) {
          logger.info(`C3000 ${this.ip} - ✅ StorageStatistic successful with HostID=${hostId}`);
          commandSuccessful = true;
          break; // Success! Exit loop
        }
        
        // Check if error is "Invalid HI" (0x0001) - try next HostID
        const errorCode = responseCode & 0xFFFF;
        if (errorCode === 0x0001) {
          logger.debug(`C3000 ${this.ip} - StorageStatistic HostID=${hostId} invalid (error 0x0001), trying next...`);
          continue; // Try next HostID
        } else {
          // Different error - stop trying
          logger.warn(`C3000 ${this.ip} - StorageStatistic failed with error: ${validation.error}`);
          break;
        }
      }
      
      // Check if we succeeded with any HostID
      if (!commandSuccessful) {
        logger.error(`C3000 ${this.ip} - ❌ StorageStatistic command failed with all HostIDs`);
        return null;
      }
      
      logger.info(`C3000 ${this.ip} - ✅ StorageStatistic command successful, reading storage data...`);
      
      // Step 2: Wait for DataReady flag and read storage data
      let dataReady = false;
      let retries = 0;
      const maxRetries = 5;
      
      while (!dataReady && retries < maxRetries) {
        const dataReadyValue = await this.readCGIValue('DB904.DBW604', 'u'); // DataReady
        if (dataReadyValue !== null) {
          // Check if LSB is set (data ready) - per C3000 documentation
          const lsb = dataReadyValue & 0x0001;
          if (lsb === 1) {
            dataReady = true;
            logger.info(`C3000 ${this.ip} - ✅ Storage data ready (DataReady=${dataReadyValue}, LSB=${lsb}) after ${retries + 1} retries`);
          } else {
            logger.debug(`C3000 ${this.ip} - Storage data not ready (DataReady=${dataReadyValue}, LSB=${lsb}), retry ${retries + 1}/${maxRetries}`);
          }
        }
        
        if (!dataReady) {
          retries++;
          await new Promise(resolve => setTimeout(resolve, 100)); // Wait 100ms
        }
      }
      
      if (!dataReady) {
        logger.error(`C3000 ${this.ip} - ❌ Storage data not ready after ${maxRetries} retries`);
        return null;
      }
      
      // Step 3: Read all storage statistics parameters
      const storageData = {};
      
      // Read storage parameters (based on C3000 CGI documentation)
      const storageParams = [
        { name: 'ShelvesOccupied', address: 'DB904.DBD576', format: 'u' },    // Number of occupied shelves
        { name: 'ShelvesOverall', address: 'DB904.DBD580', format: 'u' },     // Total number of shelves
        { name: 'ShelvesOptiFree', address: 'DB904.DBD584', format: 'u' },    // Free shelves for optimized storage
        { name: 'ShelvesFixFree', address: 'DB904.DBD588', format: 'u' },     // Free shelves for fixed storage
        { name: 'StorageMaxHeight', address: 'DB904.DBW592', format: 'u' },   // Maximum height (mm)
        { name: 'ShuttleFilled', address: 'DB904.DBW594', format: 'u' },      // Occupancy rate (%)
        { name: 'CurrentLoadFront', address: 'DB904.DBD596', format: 'u' },   // Net weight front side (kg)
        { name: 'CurrentLoadRear', address: 'DB904.DBD600', format: 'u' }     // Net weight rear side (kg)
      ];
      
      for (const param of storageParams) {
        const value = await this.readCGIValue(param.address, param.format);
        if (value !== null) {
          // Handle MSB encoding for valid data (per C3000 documentation)
          let actualValue = 0;
          if (param.address.includes('DBD')) {
            // 32-bit values: Check if MSB is set (valid data)
            if ((value & 0x80000000) !== 0) {
              actualValue = value & 0x7FFFFFFF; // Extract lower 31 bits
            } else if (value >= 0 && value < 100000) {
              actualValue = value; // Direct value for some machines
            }
          } else {
            // 16-bit values: Check if MSB is set (valid data)
            if ((value & 0x8000) !== 0) {
              actualValue = value & 0x7FFF; // Extract lower 15 bits
            } else if (value >= 0 && value < 10000) {
              actualValue = value; // Direct value for some machines
            }
          }
          storageData[param.name] = actualValue;
          logger.debug(`C3000 ${this.ip} - ${param.name}: ${actualValue} (raw: ${value})`);
        } else {
          storageData[param.name] = 0;
          logger.warn(`C3000 ${this.ip} - Failed to read ${param.name} from ${param.address}`);
        }
      }
      
      // Calculate derived values
      const totalCapacity = storageData.ShelvesOverall || 0;
      const occupied = storageData.ShelvesOccupied || 0;
      const available = totalCapacity - occupied;
      const occupancyPercent = totalCapacity > 0 ? Math.round((occupied / totalCapacity) * 100) : 0;
      const totalWeight = (storageData.CurrentLoadFront || 0) + (storageData.CurrentLoadRear || 0);
      
      const result = {
        totalCapacity,
        occupied,
        available,
        occupancyPercent,
        optimizedFree: storageData.ShelvesOptiFree || 0,
        fixedFree: storageData.ShelvesFixFree || 0,
        maxHeight: storageData.StorageMaxHeight || 0,
        currentLoadFront: storageData.CurrentLoadFront || 0,
        currentLoadRear: storageData.CurrentLoadRear || 0,
        totalWeight,
        systemOccupancy: storageData.ShuttleFilled || 0
      };
      
      logger.info(`C3000 ${this.ip} - 📊 STORAGE STATISTICS:`);
      logger.info(`  → Total Capacity: ${totalCapacity} shelves`);
      logger.info(`  → Occupied: ${occupied} shelves (${occupancyPercent}%)`);
      logger.info(`  → Available: ${available} shelves (Optimized: ${result.optimizedFree}, Fixed: ${result.fixedFree})`);
      logger.info(`  → Max Height: ${result.maxHeight} mm`);
      logger.info(`  → Current Load: ${totalWeight} kg (Front: ${result.currentLoadFront}, Rear: ${result.currentLoadRear})`);
      logger.info(`  → System Occupancy: ${result.systemOccupancy}%`);
      
      logger.info(`C3000 ${this.ip} - ✅ Capacity data collected: ${totalCapacity} total, ${occupied} occupied, ${available} available`);
      
      return result;
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - ❌ StorageStatistic error: ${error.message}`);
      return null;
    }
  }

  /**
   * Test connection using GetVersion command (0x0001) or fallback methods
   */
  async testConnection() {
    try {
      // First try GetVersion command to test connectivity
      const versionTest = await this.testCGIConnection();
      if (versionTest) {
        return true;
      }
      
      // Fallback to status check
      const status = await this.getStatus();
      if (status !== 'ERROR') {
        return true;
      }
      
      // Try alternative endpoints as last resort
      const altStatus = await this.getStatusAlternative();
      return altStatus !== 'ERROR';
      
    } catch (error) {
      logger.error(`C3000 ${this.ip}:${this.port} - Connection test failed:`, error);
      return false;
    }
  }

  /**
   * Test CGI connection using GetVersion command (0x0001)
   */
  async testCGIConnection() {
    try {
      // Use GetVersion command to test connectivity
      const versionUrl = `${this.baseUrl}/cgi-bin/writeVal.exe?PDP,,DB904.DBW2,u+1`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(versionUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Machine-Monitor/1.0',
          'Accept': 'text/plain'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        return false;
      }
      
      // Read the response
      const responseData = await this.readCGIResponse();
      const responseCode = parseInt(responseData);
      
      // Check if GetVersion was successful (0x00010000)
      return responseCode === 0x00010000;
      
    } catch (error) {
      logger.debug(`C3000 ${this.ip}:${this.port} - CGI connection test failed:`, error.message);
      return false;
    }
  }
}

module.exports = C3000HTTPClient;
