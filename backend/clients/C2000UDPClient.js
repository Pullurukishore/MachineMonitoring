const dgram = require('dgram');
const { logger } = require('../db/database');

class C2000UDPClient {
  constructor(ip, port = 2003) {
    this.ip = ip;
    this.port = port; // Port where machine listens for requests
    this.timeout = 5000; // 5 second timeout
    this.lastStatus = null;
    this.lastStatusTime = null;
    this.listener = null;
    this.isListening = false;
  }

  /**
   * Create T3 telegram for checking loading height (Command 'V' with M1000=2)
   * Triggers measurement process for height and weight
   * Format: STX + 'V' + 14 data bytes + ETX (17 bytes total)
   */
  createCheckHeightTelegram() {
    const message = 'V01000000000200'; // V + H_ID(01) + user data with M1000=2
    
    const data = Buffer.concat([
      Buffer.from([0x02]),
      Buffer.from(message),
      Buffer.from([0x03]),
    ]);
    
    return data;
  }

  /**
   * Create T3 telegram for requesting unit status (Command 'W')
   * ✅ WORKING: Matches test script that successfully gets response
   * Format: STX + 'W' + 14 data bytes + ETX (17 bytes total)
   */
  createStatusRequestTelegram() {
    const message = 'W01000000000001'; // 14 bytes (W + 13 digits)
    
    // Wrap with STX (0x02) and ETX (0x03) exactly like working test
    const data = Buffer.concat([
      Buffer.from([0x02]),
      Buffer.from(message),
      Buffer.from([0x03]),
    ]);
    
    return data;
  }
  
  /**
   * Format buffer as hex string for debugging
   */
  formatHex(buffer) {
    return Array.from(buffer)
      .map(b => b.toString(16).padStart(2, '0'))
      .join(' ');
  }

  /**
   * Parse response telegram to extract machine status and detailed data
   * Returns object with status and detailed protocol data
   * 
   * Broadcast format (from Hercules): 01023100000080 (14 bytes, no STX/ETX)
   * Response format: G10+G1+T100+T10+T1+n+e+f+g+h+E1000+E100+E10+E1 (+ optional Z+H10+H1)
   */
  parseStatusResponse(buffer) {
    try {
      const response = buffer.toString('ascii');
      const hexDump = this.formatHex(buffer);
      logger.debug(`C2000 Raw response (${response.length} bytes): ${response} | HEX: ${hexDump}`);
      
      // Check for NAK (communication error - machine rejected command)
      if (response.includes('NAK') || response.includes(String.fromCharCode(0x15))) {
        return { status: 'UNREACHABLE', data: null };
      }
      
      // Check for ACK (simple acknowledgment)
      if (response.includes('ACK') || response.includes(String.fromCharCode(0x06))) {
        return { status: 'RUNNING', data: null };
      }
      
      // Parse T3 broadcast status (no STX/ETX, just raw data)
      // Minimum 14 bytes: G10+G1+T100+T10+T1+n+e+f+g+h+E1000+E100+E10+E1
      if (response.length >= 14) {
        const detailedData = this.parseT3StatusFields(response);
        
        // IMPROVED ERROR DETECTION: Check multiple T3 protocol status indicators
        // Based on T3 protocol documentation v1.14
        // IGNORE error code 0001 (Access denied / Manual mode) - this is normal operation, not a machine error
        const hasErrorCode = detailedData.error_code && detailedData.error_code !== '0000' && detailedData.error_code !== '0001';
        const safetyDeviceError = !detailedData.safety_device_ok; // Safety device released = ERROR
        
        // Determine status based on T3 status flags
        // NOTE: unit_running = false means machine is IDLE/STOPPED, NOT an error
        let status = 'RUNNING';
        if (hasErrorCode || safetyDeviceError) {
          status = 'ERROR';
          logger.warn(`C2000 ${this.ip} - ⚠️ ERROR DETECTED ⚠️`);
          logger.warn(`  → T3 Error Code: ${detailedData.error_code}`);
          logger.warn(`  → Safety Device OK: ${detailedData.safety_device_ok}`);
          logger.warn(`  → Unit Running: ${detailedData.unit_running}`);
          logger.warn(`  → Tray in Opening: ${detailedData.access_opening_active}`);
        } else {
          logger.debug(`C2000 ${this.ip} - Status: RUNNING (no errors detected, idle=${!detailedData.unit_running})`);
        }
        
        return { status, data: detailedData };
      }
      
      // If we get any response, machine is communicating
      return { 
        status: response.length > 0 ? 'RUNNING' : 'ERROR',
        data: null
      };
      
    } catch (error) {
      logger.error('Error parsing C2000 status response:', error);
      return { status: 'UNREACHABLE', data: null };
    }
  }
  
  /**
   * Parse T3 protocol status fields from response
   * Based on T3 documentation page 26
   */
  parseT3StatusFields(response) {
    try {
      // Remove STX (0x02) and ETX (0x03) if present
      let data = response.replace(/[\x02\x03]/g, '');
      
      logger.debug(`C2000 Parsing T3 fields from: ${data}`);
      
      // T3 Status Response Structure (from documentation):
      // G10(1) + G1(1) + T100(1) + T10(1) + T1(1) + n(1) + e(1) + f(1) + g(1) + h(1) + E1000(1) + E100(1) + E10(1) + E1(1) + Z(1) + H10(1) + H1(1)
      
      const fields = {
        current_tray: 0,
        tray_height: 0,
        tray_weight: 0,
        access_locked: false,
        tray_position: 0,
        tray_depth: 0,
        quantity: 0,
        error_code: '0000',
        unit_running: false,
        safety_device_ok: true,
        access_opening_active: true,
        e1_buffer_access: false,
        e2_buffer_access: false,
        computer_call_status: 0,
        protocol_used: 'T3/UDP'
      };
      
      if (data.length >= 15) {
        // Tray number: T100 + T10 + T1 (positions 2, 3, 4)
        const t100 = parseInt(data.charAt(2)) || 0;
        const t10 = parseInt(data.charAt(3)) || 0;
        const t1 = parseInt(data.charAt(4)) || 0;
        fields.current_tray = t100 * 100 + t10 * 10 + t1;
        
        if (fields.current_tray > 0) {
          logger.info(`C2000 ${this.ip} - ✅ Tray detected: Tray #${fields.current_tray} (T3: ${t100}${t10}${t1})`);
        } else {
          logger.debug(`C2000 ${this.ip} - No tray present (T3 tray digits: ${t100}${t10}${t1})`);
        }
        
        // Status flags (positions 5-9)
        const n = data.charAt(5); // Tray in opening (1 = yes)
        const e = data.charAt(6); // Safety device (0 = OK, 1 = released)
        const f = data.charAt(7); // Unit running (1 = running)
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
        // Format: "00" to "99" (2 digits, e.g., "25" = 25)
        // Available after measuring process
        if (data.length >= 17) {
          const h10 = data.charAt(15);
          const h1 = data.charAt(16);
          fields.tray_height = parseInt(h10 + h1) || 0;
          logger.debug(`C2000 ${this.ip} - Height raw: H10='${h10}' H1='${h1}' → ${fields.tray_height}`);
        }
        
        // Computer call status: i (position 17)
        if (data.length >= 18) {
          const i = parseInt(data.charAt(17)) || 0;
          fields.computer_call_status = i;
        }
        
        // Weight/Load: W1000 + W100 + W10 + W1 (positions 18-21)
        // Format: "0000" to "9999" (4 digits, e.g., "0750" = 750)
        if (data.length >= 22) {
          const w1000 = data.charAt(18);
          const w100 = data.charAt(19);
          const w10 = data.charAt(20);
          const w1 = data.charAt(21);
          fields.tray_weight = parseInt(w1000 + w100 + w10 + w1) || 0;
          logger.debug(`C2000 ${this.ip} - Weight raw: W1000='${w1000}' W100='${w100}' W10='${w10}' W1='${w1}' → ${fields.tray_weight}`);
        }
        
        logger.info(`C2000 ${this.ip} - Parsed T3 Status: Tray=${fields.current_tray}, Height=${fields.tray_height}, Weight=${fields.tray_weight}, Running=${fields.unit_running}, Error=${fields.error_code}`);
      }
      
      return fields;
      
    } catch (error) {
      logger.error('Error parsing T3 status fields:', error);
      return {
        current_tray: 0,
        tray_height: 0,
        access_locked: false,
        error_code: '0000',
        unit_running: false,
        safety_device_ok: true,
        access_opening_active: true,
        e1_buffer_access: false,
        e2_buffer_access: false,
        protocol_used: 'T3/UDP'
      };
    }
  }

  /**
   * Start listening for UDP broadcasts from C2000 machine
   * The machine sends "Sign-of-Life" status messages periodically
   */
  startListener() {
    if (this.isListening) {
      return;
    }

    this.listener = dgram.createSocket('udp4');

    this.listener.on('message', (msg, rinfo) => {
      // Only process messages from our target machine
      if (rinfo.address === this.ip) {
        logger.debug(`C2000 ${this.ip}:${this.port} - Broadcast received from ${rinfo.address}:${rinfo.port} - ${this.formatHex(msg)}`);
        
        const result = this.parseStatusResponse(msg);
        this.lastStatus = result;
        this.lastStatusTime = Date.now();
        
        logger.info(`C2000 ${this.ip} - Status updated from broadcast: ${result.status}`);
      }
    });

    this.listener.on('error', (err) => {
      logger.error(`C2000 ${this.ip}:${this.port} - Listener error:`, err);
    });

    this.listener.on('listening', () => {
      const address = this.listener.address();
      logger.info(`C2000 ${this.ip} - UDP listener started on ${address.address}:${address.port}`);
      this.isListening = true;
    });

    // Bind to the port to receive broadcasts
    this.listener.bind(this.port);
  }

  /**
   * Stop the UDP listener
   */
  stopListener() {
    if (this.listener) {
      this.listener.close();
      this.listener = null;
      this.isListening = false;
      logger.info(`C2000 ${this.ip} - UDP listener stopped`);
    }
  }

  /**
   * Get machine status via UDP request/response
   * Implements correct command sequence for height and weight:
   * 1. Send Command V (M1000=2) - Check loading height
   * 2. Wait 1 second
   * 3. Send Command W - Query measurements
   * 
   * ✅ CRITICAL: Do NOT bind() the socket! Send directly like Hercules does.
   * The machine rejects telegrams from bound sockets (returns NAK).
   */
  async getStatus() {
    return new Promise(async (resolve) => {
      const client = dgram.createSocket('udp4'); // Simple socket, no options
      let commandPhase = 'checkHeight'; // Track which command we're sending
      
      // Set timeout
      const timeoutId = setTimeout(() => {
        client.close();
        logger.warn(`C2000 ${this.ip}:${this.port} - Request timeout (no response after ${this.timeout}ms)`);
        resolve({ status: 'UNREACHABLE', data: null });
      }, this.timeout);

      // Handle response
      client.on('message', (msg, rinfo) => {
        // Only process response after we've sent the status request (queryStatus phase)
        if (commandPhase !== 'queryStatus') {
          logger.debug(`C2000 ${this.ip}:${this.port} - Ignoring response in phase: ${commandPhase}`);
          return;
        }
        
        clearTimeout(timeoutId);
        
        // Step 1: Send ACK back to machine (protocol requirement)
        const ACK_BYTE = Buffer.from([0x06]);
        client.send(ACK_BYTE, this.port, this.ip, (err) => {
          if (err) {
            logger.warn(`C2000 ${this.ip}:${this.port} - Failed to send ACK:`, err);
          } else {
            logger.info(`C2000 ${this.ip}:${this.port} - ACK sent to machine (end of dialogue)`);
          }
        });
        
        // Step 2: Parse response
        const hexDump = this.formatHex(msg);
        const asciiDump = msg.toString('ascii').replace(/[\x00-\x1F\x7F]/g, (c) => `<${c.charCodeAt(0).toString(16).padStart(2, '0')}>`);
        logger.info(`C2000 ${this.ip}:${this.port} - Response received from ${rinfo.address}:${rinfo.port}`);
        logger.info(`  → HEX: ${hexDump}`);
        logger.info(`  → ASCII: ${asciiDump}`);
        logger.info(`  → Length: ${msg.length} bytes`);
        
        const result = this.parseStatusResponse(msg);
        
        // Step 3: Close connection
        client.close();
        resolve(result);
      });

      // Handle errors
      client.on('error', (err) => {
        clearTimeout(timeoutId);
        client.close();
        logger.error(`C2000 ${this.ip}:${this.port} - UDP error:`, err);
        resolve({ status: 'UNREACHABLE', data: null });
      });

      // Step 1: Send Command V (M1000=2) to check loading height
      const checkHeightTelegram = this.createCheckHeightTelegram();
      const hexDump1 = this.formatHex(checkHeightTelegram);
      logger.info(`C2000 ${this.ip}:${this.port} - Step 1: Check height telegram sent (Command V, M1000=2)`);
      logger.debug(`  → HEX: ${hexDump1}`);
      
      client.send(checkHeightTelegram, this.port, this.ip, (err) => {
        if (err) {
          clearTimeout(timeoutId);
          client.close();
          logger.error(`C2000 ${this.ip}:${this.port} - Send error:`, err);
          resolve({ status: 'UNREACHABLE', data: null });
        } else {
          // Step 2: Wait 1 second, then send Command W
          setTimeout(() => {
            const statusTelegram = this.createStatusRequestTelegram();
            const hexDump2 = this.formatHex(statusTelegram);
            const asciiDump2 = statusTelegram.toString('ascii').replace(/[\x00-\x1F\x7F]/g, (c) => `<${c.charCodeAt(0).toString(16).padStart(2, '0')}>`);
            logger.info(`C2000 ${this.ip}:${this.port} - Step 3: Status request telegram sent (Command W)`);
            logger.debug(`  → HEX: ${hexDump2}`);
            logger.debug(`  → ASCII: ${asciiDump2}`);
            commandPhase = 'queryStatus';
            
            client.send(statusTelegram, this.port, this.ip, (err) => {
              if (err) {
                clearTimeout(timeoutId);
                client.close();
                logger.error(`C2000 ${this.ip}:${this.port} - Send error:`, err);
                resolve({ status: 'UNREACHABLE', data: null });
              }
            });
          }, 1000);
        }
      });
    });
  }

  /**
   * Parse detailed status from T3 telegram response
   */
  parseDetailedStatusResponse(buffer) {
    try {
      const response = buffer.toString('ascii');
      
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
        protocol: 'UDP'
      };

      // Parse T3 protocol fields from fixed positions
      if (response.length >= 18) { // Minimum length for complete T3 response
        try {
          // Extract fields based on T3 protocol structure
          // Positions based on the telegram structure: STX + H_ID(2) + H_FC(1) + G10(1) + G1(1) + PS1(1) + PS2(1) + T100(1) + T10(1) + T1(1) + P10(1) + P1(1) + T(1) + M1000(1) + M100(1) + M10(1) + M1(1) + ETX
          
          // Tray number (T100, T10, T1) - positions 7, 8, 9
          const trayHundreds = parseInt(response.charAt(7)) || 0;
          const trayTens = parseInt(response.charAt(8)) || 0;
          const trayUnits = parseInt(response.charAt(9)) || 0;
          detailedData.tray = trayHundreds * 100 + trayTens * 10 + trayUnits;
          
          // Position (P10, P1) - positions 10, 11
          const positionTens = parseInt(response.charAt(10)) || 0;
          const positionUnits = parseInt(response.charAt(11)) || 0;
          detailedData.position = positionTens * 10 + positionUnits;
          
          // Depth (T) - position 12
          detailedData.depth = parseInt(response.charAt(12)) || 0;
          
          // Quantity (M1000, M100, M10, M1) - positions 13, 14, 15, 16
          const qtyThousands = parseInt(response.charAt(13)) || 0;
          const qtyHundreds = parseInt(response.charAt(14)) || 0;
          const qtyTens = parseInt(response.charAt(15)) || 0;
          const qtyUnits = parseInt(response.charAt(16)) || 0;
          detailedData.quantity = qtyThousands * 1000 + qtyHundreds * 100 + qtyTens * 10 + qtyUnits;
          
        } catch (parseError) {
          logger.debug('Error parsing T3 fields, using defaults:', parseError.message);
        }
      }

      return detailedData;
    } catch (error) {
      logger.error('Error parsing detailed C2000 UDP status:', error);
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
        protocol: 'UDP'
      };
    }
  }

  /**
   * Get detailed machine status via UDP T3 protocol
   */
  async getDetailedStatus() {
    return new Promise((resolve) => {
      const client = dgram.createSocket('udp4');
      const telegram = this.createStatusRequestTelegram();
      
      // Set timeout
      const timeoutId = setTimeout(() => {
        client.close();
        resolve(null);
      }, this.timeout);

      // Handle response
      client.on('message', (msg, rinfo) => {
        clearTimeout(timeoutId);
        client.close();
        
        const detailedStatus = this.parseDetailedStatusResponse(msg);
        resolve(detailedStatus);
      });

      // Handle errors
      client.on('error', (err) => {
        clearTimeout(timeoutId);
        client.close();
        resolve(null);
      });

      // Send status request telegram
      client.send(telegram, this.port, this.ip, (err) => {
        if (err) {
          clearTimeout(timeoutId);
          client.close();
          resolve(null);
        }
      });
    });
  }

  /**
   * Test connection to the machine
   */
  async testConnection() {
    try {
      const status = await this.getStatus();
      return status !== 'ERROR';
    } catch (error) {
      logger.error(`C2000 ${this.ip}:${this.port} - Connection test failed:`, error);
      return false;
    }
  }
}

module.exports = C2000UDPClient;
