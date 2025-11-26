const net = require('net');
const { logger } = require('../db/database');

/**
 * C2000 TCP Client implementing T3 Protocol over TCP/IP
 * Based on T3 Protocol Documentation v1.14 (Pages 279-333)
 * 
 * Connection Principle (Page 329):
 * - C2000 is the SERVER, Host system is the CLIENT
 * - Connection uses TCP/IP Socket Interface (Level 4, OSI model)
 * - Each telegram requires acknowledgment at application level
 */
class C2000TCPClient {
  constructor(ip, port = 2003) {
    this.ip = ip;
    this.port = port;
    this.timeout = 5000; // 5 second timeout
    this.socket = null;
  }

  /**
   * Create T3 telegram for requesting unit status (Command 'W')
   * Based on T3 protocol documentation page 26 (Table 3.2)
   */
  createStatusRequestTelegram() {
    // T3 Telegram structure:
    // STX + H_ID(2) + H_FC(1) + G10(1) + G1(1) + PS1(1) + PS2(1) + T100(1) + T10(1) + T1(1) + P10(1) + P1(1) + T(1) + M1000(1) + M100(1) + M10(1) + M1(1) + ETX
    const STX = String.fromCharCode(0x02); // Start of text
    const ETX = String.fromCharCode(0x03); // End of text
    
    // Header fields
    const H_ID = '01';        // 2-digit telegram ID
    const H_FC = 'W';         // Function Code - Request unit status (W = 87 decimal)
    
    // User data fields (all filled with '0' as per documentation page 9)
    const G10 = '1';          // Access opening ID (tens)
    const G1 = '0';           // Access opening ID (units)
    const PS1 = '0';          // Position field 1
    const PS2 = '0';          // Position field 2
    const T100 = '0';         // Tray number hundreds
    const T10 = '0';          // Tray number tens
    const T1 = '0';           // Tray number units
    const P10 = '0';          // Position tens
    const P1 = '0';           // Position units
    const T = '0';            // Depth
    const M1000 = '0';        // Quantity thousands
    const M100 = '0';         // Quantity hundreds
    const M10 = '0';          // Quantity tens
    const M1 = '0';           // Quantity units
    
    // Construct complete telegram according to manual
    const telegram = STX + H_ID + H_FC + G10 + G1 + PS1 + PS2 + T100 + T10 + T1 + P10 + P1 + T + M1000 + M100 + M10 + M1 + ETX;
    
    logger.debug(`C2000 TCP ${this.ip}:${this.port} - Created status request telegram (${telegram.length} bytes)`);
    return Buffer.from(telegram, 'ascii');
  }

  /**
   * Parse T3 protocol status response
   * Based on documentation page 26 (Section 3.4.1 - Unit status response)
   */
  parseStatusResponse(buffer) {
    try {
      const response = buffer.toString('ascii');
      logger.debug(`C2000 TCP ${this.ip}:${this.port} - Raw response (${response.length} bytes): ${this.formatHex(buffer)}`);
      
      // Check for control characters
      const ACK = String.fromCharCode(0x06); // Positive acknowledgment
      const NAK = String.fromCharCode(0x15); // Negative acknowledgment
      const STX = String.fromCharCode(0x02); // Start of text
      const ETX = String.fromCharCode(0x03); // End of text
      
      // Check for NAK (communication error - command rejected)
      if (response.includes(NAK) || response.charCodeAt(0) === 0x15) {
        logger.warn(`C2000 TCP ${this.ip}:${this.port} - NAK received (command rejected)`);
        return { status: 'UNREACHABLE', data: null };
      }
      
      // Check for simple ACK (command accepted but no data)
      if (response.includes(ACK) || response.charCodeAt(0) === 0x06) {
        logger.info(`C2000 TCP ${this.ip}:${this.port} - ACK received (machine responding)`);
        return { status: 'RUNNING', data: null };
      }
      
      // Parse detailed T3 status telegram (STX...ETX format)
      if (response.includes(STX) && response.includes(ETX)) {
        const detailedData = this.parseT3StatusFields(response);
        
        // Determine status based on T3 protocol flags
        // IGNORE error code 0001 (Access denied / Manual mode) - this is normal operation, not a machine error
        const hasErrorCode = detailedData.error_code && detailedData.error_code !== '0000' && detailedData.error_code !== '0001';
        const safetyDeviceError = !detailedData.safety_device_ok;
        
        let status = 'RUNNING';
        if (hasErrorCode || safetyDeviceError) {
          status = 'ERROR';
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - ERROR detected: Code=${detailedData.error_code}, Safety=${detailedData.safety_device_ok}`);
        } else {
          logger.info(`C2000 TCP ${this.ip}:${this.port} - Status OK (Running=${detailedData.unit_running}, Tray=${detailedData.current_tray})`);
        }
        
        return { status, data: detailedData };
      }
      
      // If we get any response, machine is communicating
      logger.info(`C2000 TCP ${this.ip}:${this.port} - Response received (${response.length} bytes)`);
      return { 
        status: response.length > 0 ? 'RUNNING' : 'ERROR',
        data: null
      };
      
    } catch (error) {
      logger.error(`C2000 TCP ${this.ip}:${this.port} - Error parsing response:`, error);
      return { status: 'UNREACHABLE', data: null };
    }
  }

  /**
   * Parse T3 protocol status fields from response telegram
   * Based on documentation page 26 (Section 3.4.1)
   * 
   * Response format: STX + G10 + G1 + T100 + T10 + T1 + n + e + f + g + h + E1000 + E100 + E10 + E1 + Z + H10 + H1 + ETX
   */
  parseT3StatusFields(response) {
    try {
      // Remove STX (0x02) and ETX (0x03) control characters
      let data = response.replace(/[\x02\x03]/g, '');
      
      logger.debug(`C2000 TCP - Parsing T3 fields from: "${data}" (${data.length} chars)`);
      
      const fields = {
        current_tray: 0,
        tray_height: 0,
        access_locked: false,
        tray_position: 0,
        tray_depth: 0,
        quantity: 0,
        error_code: '0000',
        unit_running: false,
        safety_device_ok: true,
        access_opening_active: false,
        e1_buffer_access: false,
        e2_buffer_access: false,
        protocol_used: 'T3/TCP'
      };
      
      if (data.length >= 15) {
        // Skip G10 + G1 (access opening ID) - positions 0, 1
        // Tray number: T100 + T10 + T1 (positions 2, 3, 4)
        const t100 = parseInt(data.charAt(2)) || 0;
        const t10 = parseInt(data.charAt(3)) || 0;
        const t1 = parseInt(data.charAt(4)) || 0;
        fields.current_tray = t100 * 100 + t10 * 10 + t1;
        
        // Status flags (positions 5-9)
        const n = data.charAt(5); // Tray in opening (1 = yes, 0 = no)
        const e = data.charAt(6); // Safety device (0 = OK, 1 = released/ERROR)
        const f = data.charAt(7); // Unit running (1 = running, 0 = idle)
        const g = data.charAt(8); // E1 buffer access (1 = active)
        const h = data.charAt(9); // E2 buffer access (1 = active)
        
        fields.unit_running = f === '1';
        fields.safety_device_ok = e === '0';
        fields.access_opening_active = n === '1';
        fields.e1_buffer_access = g === '1';
        fields.e2_buffer_access = h === '1';
        
        // Error code: E1000 + E100 + E10 + E1 (positions 10-13)
        if (data.length >= 14) {
          fields.error_code = data.substring(10, 14);
        }
        
        // Access authorization: Z (position 14)
        // 0 = Access opening active, 1 = Access opening locked
        if (data.length >= 15) {
          const z = data.charAt(14);
          fields.access_locked = z === '1';
        }
        
        // Tray height: H10 + H1 (positions 15-16)
        if (data.length >= 17) {
          const h10 = parseInt(data.charAt(15)) || 0;
          const h1 = parseInt(data.charAt(16)) || 0;
          fields.tray_height = h10 * 10 + h1;
        }
        
        logger.info(`C2000 TCP - Parsed T3 Status:`);
        logger.info(`  → Tray: ${fields.current_tray} (Height: ${fields.tray_height})`);
        logger.info(`  → Running: ${fields.unit_running}, Error: ${fields.error_code}`);
        logger.info(`  → Safety OK: ${fields.safety_device_ok}, Access Active: ${fields.access_opening_active}`);
        logger.info(`  → Locked: ${fields.access_locked}`);
      }
      
      return fields;
      
    } catch (error) {
      logger.error('C2000 TCP - Error parsing T3 status fields:', error);
      return {
        current_tray: 0,
        tray_height: 0,
        access_locked: false,
        error_code: '0000',
        unit_running: false,
        safety_device_ok: true,
        access_opening_active: false,
        e1_buffer_access: false,
        e2_buffer_access: false,
        protocol_used: 'T3/TCP'
      };
    }
  }

  /**
   * Format buffer as hex string for debugging
   */
  formatHex(buffer) {
    return Array.from(buffer)
      .map(b => '0x' + b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
  }

  /**
   * Get machine status via TCP T3 protocol
   * Implements Client-Server connection as per documentation page 329
   */
  async getStatus() {
    return new Promise((resolve) => {
      let responseReceived = false;
      let responseBuffer = Buffer.alloc(0);
      
      // Create TCP socket (Client)
      this.socket = new net.Socket();
      
      // Set timeout
      const timeoutId = setTimeout(() => {
        if (!responseReceived) {
          this.socket.destroy();
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - Connection timeout (${this.timeout}ms)`);
          resolve({ status: 'UNREACHABLE', data: null });
        }
      }, this.timeout);

      // Handle connection established
      this.socket.on('connect', () => {
        logger.info(`C2000 TCP ${this.ip}:${this.port} - ✅ TCP connection established`);
        
        // Send T3 status request telegram
        const telegram = this.createStatusRequestTelegram();
        this.socket.write(telegram);
        logger.debug(`C2000 TCP ${this.ip}:${this.port} - Status request sent (${telegram.length} bytes)`);
      });

      // Handle data received
      this.socket.on('data', (data) => {
        responseReceived = true;
        responseBuffer = Buffer.concat([responseBuffer, data]);
        
        logger.debug(`C2000 TCP ${this.ip}:${this.port} - Data received (${data.length} bytes)`);
        
        // Check if we have complete telegram (ends with ETX)
        const ETX = 0x03;
        const ACK = 0x06;
        const NAK = 0x15;
        
        if (data.includes(ETX) || data.includes(ACK) || data.includes(NAK)) {
          clearTimeout(timeoutId);
          this.socket.destroy();
          
          const result = this.parseStatusResponse(responseBuffer);
          resolve(result);
        }
      });

      // Handle connection errors
      this.socket.on('error', (err) => {
        clearTimeout(timeoutId);
        responseReceived = true;
        
        if (err.code === 'ECONNREFUSED') {
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - Connection refused (port not listening)`);
        } else if (err.code === 'ETIMEDOUT') {
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - Connection timeout`);
        } else if (err.code === 'EHOSTUNREACH') {
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - Host unreachable`);
        } else {
          logger.error(`C2000 TCP ${this.ip}:${this.port} - Connection error:`, err.message);
        }
        
        resolve({ status: 'UNREACHABLE', data: null });
      });

      // Handle connection close
      this.socket.on('close', () => {
        clearTimeout(timeoutId);
        if (!responseReceived) {
          logger.warn(`C2000 TCP ${this.ip}:${this.port} - Connection closed without response`);
          resolve({ status: 'UNREACHABLE', data: null });
        }
      });

      // Initiate TCP connection to C2000 server
      logger.debug(`C2000 TCP ${this.ip}:${this.port} - Initiating TCP connection...`);
      this.socket.connect(this.port, this.ip);
    });
  }

  /**
   * Test TCP connection to the machine
   */
  async testConnection() {
    try {
      const result = await this.getStatus();
      return result.status !== 'UNREACHABLE' && result.status !== 'ERROR';
    } catch (error) {
      logger.error(`C2000 TCP ${this.ip}:${this.port} - Connection test failed:`, error);
      return false;
    }
  }

  /**
   * Close any open connections
   */
  close() {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }
}

module.exports = C2000TCPClient;
