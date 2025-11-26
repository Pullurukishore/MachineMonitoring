const dgram = require('dgram');
const { logger } = require('../db/database');

class C3000UDPClient {
  constructor(ip, port = 2003) {
    this.ip = ip;
    this.port = port; // Default T3 UDP port for C3000 from customer screenshots
    this.timeout = 5000; // 5 second timeout
  }

  /**
   * Create T3 telegram for requesting unit status (Command 'W')
   * Similar to C2000 but may have different port and slight variations
   */
  createStatusRequestTelegram() {
    // T3 Telegram structure for C3000:
    // STX + ID + FC + G10 + G1 + ... + ETX
    const STX = String.fromCharCode(0x02); // Start of text
    const ETX = String.fromCharCode(0x03); // End of text
    
    // Telegram components
    const telegramId = '01'; // 2-digit telegram ID
    const functionCode = 'W'; // Request unit status
    const accessOpening = '1'; // G10 - Access opening ID
    const accessOpeningSub = '0'; // G1 - Sub access opening
    
    // Padding fields (filled with '0' as per documentation)
    const padding = '0'.repeat(20); // Fill remaining fields with zeros
    
    // Construct telegram
    const telegram = STX + telegramId + functionCode + accessOpening + accessOpeningSub + padding + ETX;
    
    return Buffer.from(telegram, 'ascii');
  }

  /**
   * Parse response telegram to extract machine status
   * Based on T3 protocol - WARNING: This is a basic implementation
   * Full T3 protocol specification is in a separate document
   */
  parseStatusResponse(buffer) {
    try {
      const response = buffer.toString('ascii');
      logger.debug(`C3000 UDP Raw response (${buffer.length} bytes): ${response}`);
      
      // Check for negative acknowledgment (NAK)
      // NAK means UDP is disabled (CGI mode active) - this is NORMAL configuration, not an error
      // The machine is working fine, just not accepting UDP commands
      if (response.includes('NAK') || response.includes(String.fromCharCode(0x15))) {
        logger.debug(`C3000 UDP - NAK received (CGI mode active, UDP disabled - machine is working normally)`);
        return 'RUNNING'; // NAK is not an error - machine is operational with CGI
      }
      
      // Check for positive acknowledgment (ACK)
      if (response.includes('ACK') || response.includes(String.fromCharCode(0x06))) {
        logger.debug(`C3000 UDP - ACK received, machine running`);
        return 'RUNNING';
      }
      
      // Check for STX/ETX framing (proper T3 telegram)
      const STX = String.fromCharCode(0x02);
      const ETX = String.fromCharCode(0x03);
      
      if (response.includes(STX) && response.includes(ETX)) {
        // Extract telegram content between STX and ETX
        const stxIndex = response.indexOf(STX);
        const etxIndex = response.indexOf(ETX);
        
        if (etxIndex > stxIndex) {
          const telegram = response.substring(stxIndex + 1, etxIndex);
          logger.debug(`C3000 UDP - T3 Telegram extracted: ${telegram}`);
          
          // Basic T3 telegram parsing (requires full specification for complete implementation)
          if (telegram.length >= 3) {
            const functionCode = telegram.charAt(2); // Function code position
            
            // Check if this is a status response
            if (functionCode === 'W' || functionCode === 'w' || functionCode === 'A') {
              logger.debug(`C3000 UDP - Status response received (FC=${functionCode})`);
              
              // TODO: Extract error codes and detailed status from telegram fields
              // This requires the complete T3 protocol specification
              
              return 'RUNNING';
            }
          }
        }
      }
      
      // Check for error indicators
      if (response.includes('ERROR') || response.includes('FAULT') || response.includes('ALARM')) {
        logger.warn(`C3000 UDP - Error indicator found in response`);
        return 'ERROR';
      }
      
      // If we get no recognizable response, cannot determine status
      if (response.length === 0) {
        logger.warn(`C3000 UDP - Empty response received`);
        return 'UNREACHABLE';
      }
      
      // Unknown response format - log for debugging
      logger.warn(`C3000 UDP - Unknown response format, assuming UNREACHABLE for communication issue`);
      logger.warn(`C3000 UDP - Response hex: ${buffer.toString('hex')}`);
      return 'UNREACHABLE';
      
    } catch (error) {
      logger.error('Error parsing C3000 UDP status response:', error);
      return 'UNREACHABLE';
    }
  }

  /**
   * Get machine status via UDP T3 protocol
   */
  async getStatus() {
    return new Promise((resolve) => {
      const client = dgram.createSocket('udp4');
      const telegram = this.createStatusRequestTelegram();
      
      logger.info(`C3000 UDP ${this.ip}:${this.port} - Sending T3 status request to REAL machine`);
      
      // Set timeout
      const timeoutId = setTimeout(() => {
        client.close();
        logger.warn(`C3000 UDP ${this.ip}:${this.port} - Request timeout (no response after ${this.timeout}ms)`);
        resolve({ status: 'UNREACHABLE', data: null });
      }, this.timeout);

      // Handle response
      client.on('message', (msg, rinfo) => {
        clearTimeout(timeoutId);
        client.close();
        
        logger.info(`C3000 UDP ${this.ip}:${this.port} - REAL RESPONSE received from ${rinfo.address}:${rinfo.port} (${msg.length} bytes)`);
        const status = this.parseStatusResponse(msg);
        logger.info(`C3000 UDP ${this.ip}:${this.port} - Parsed status: ${status}`);
        resolve({ status, data: null });
      });

      // Handle errors
      client.on('error', (err) => {
        clearTimeout(timeoutId);
        client.close();
        logger.error(`C3000 UDP ${this.ip}:${this.port} - UDP error:`, err.message);
        resolve({ status: 'UNREACHABLE', data: null });
      });

      // Send status request telegram
      client.send(telegram, this.port, this.ip, (err) => {
        if (err) {
          clearTimeout(timeoutId);
          client.close();
          logger.error(`C3000 UDP ${this.ip}:${this.port} - Send error:`, err.message);
          resolve({ status: 'UNREACHABLE', data: null });
        } else {
          logger.debug(`C3000 UDP ${this.ip}:${this.port} - T3 telegram sent (${telegram.length} bytes)`);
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

      // For T3 protocol, extract fields from fixed positions if available
      if (response.length > 10) {
        // Try to extract numerical values from the response
        // This would need to be adjusted based on actual T3 protocol specification
        const matches = response.match(/\d+/g);
        if (matches && matches.length >= 4) {
          detailedData.tray = parseInt(matches[0]) || 0;
          detailedData.position = parseInt(matches[1]) || 0;
          detailedData.depth = parseInt(matches[2]) || 0;
          detailedData.quantity = parseInt(matches[3]) || 0;
        }
      }

      return detailedData;
    } catch (error) {
      logger.error('Error parsing detailed C3000 UDP status:', error);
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
      logger.error(`C3000 UDP ${this.ip}:${this.port} - Connection test failed:`, error);
      return false;
    }
  }
}

module.exports = C3000UDPClient;
