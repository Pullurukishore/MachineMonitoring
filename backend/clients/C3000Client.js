const C3000HTTPClient = require('./C3000HTTPClient');
const C3000UDPClient = require('./C3000UDPClient');
const { logger } = require('../db/database');

class C3000Client {
  constructor(ip, httpPort = 80, udpPort = 2003) {
    this.ip = ip;
    this.httpClient = new C3000HTTPClient(ip, httpPort);
    this.udpClient = new C3000UDPClient(ip, udpPort);
    this.preferredMethod = 'HTTP'; // Start with HTTP as primary
    this.fallbackAttempts = 0;
    this.maxFallbackAttempts = 3; // After 3 HTTP failures, switch to UDP primarily
  }

  /**
   * Get machine status with HTTP primary and UDP fallback
   * Implements intelligent fallback strategy based on success/failure patterns
   * 
   * IMPORTANT: C3000 machines can only have ONE interface active at a time!
   * - Parameter 400.1 = OFF → CGI works, UDP blocked (returns NAK)
   * - Parameter 400.1 = ON → UDP works, CGI blocked (returns 0xFFF8)
   */
  async getStatus() {
    try {
      // Try HTTP first (primary method)
      if (this.preferredMethod === 'HTTP') {
        logger.debug(`C3000 ${this.ip} - Attempting HTTP status request`);
        const httpResult = await this.httpClient.getStatus();
        const httpStatus = httpResult.status || httpResult; // Support both object and string
        
        if (httpStatus === 'RUNNING' || httpStatus === 'ERROR') {
          // HTTP successful (got valid status), reset fallback counter
          this.fallbackAttempts = 0;
          logger.debug(`C3000 ${this.ip} - HTTP status: ${httpStatus}`);
          return httpResult;
        }
        
        // Check if CGI returned 0xFFF8 (no CGI interface - UDP mode active)
        if (httpResult.data && httpResult.data.machine_msg === 65528) {
          logger.warn(`C3000 ${this.ip} - CGI blocked (0xFFF8) - Machine is in UDP mode (Parameter 400.1=ON)`);
          logger.info(`C3000 ${this.ip} - Permanently switching to UDP as primary method`);
          this.preferredMethod = 'UDP';
          this.fallbackAttempts = 0;
          
          // Try UDP immediately
          const udpResult = await this.udpClient.getStatus();
          return udpResult;
        }
        
        // HTTP failed, increment fallback counter
        this.fallbackAttempts++;
        logger.warn(`C3000 ${this.ip} - HTTP failed (${httpStatus}), trying UDP fallback (attempt ${this.fallbackAttempts})`);
        
        // Try UDP fallback
        const udpResult = await this.udpClient.getStatus();
        const udpStatus = udpResult.status || udpResult;
        
        if (udpStatus === 'RUNNING' || udpStatus === 'ERROR') {
          logger.info(`C3000 ${this.ip} - UDP fallback successful: ${udpStatus}`);
          
          // If HTTP fails too many times, switch to UDP as primary
          if (this.fallbackAttempts >= this.maxFallbackAttempts) {
            logger.info(`C3000 ${this.ip} - Switching to UDP as primary method after ${this.fallbackAttempts} HTTP failures`);
            this.preferredMethod = 'UDP';
            this.fallbackAttempts = 0;
          }
          
          return udpResult;
        }
        
        logger.error(`C3000 ${this.ip} - Both HTTP and UDP failed (HTTP: ${httpStatus}, UDP: ${udpStatus})`);
        return { status: 'UNREACHABLE', data: null };
      }
      
      // Try UDP first (when it becomes primary method)
      else {
        logger.debug(`C3000 ${this.ip} - Attempting UDP status request (primary)`);
        const udpResult = await this.udpClient.getStatus();
        const udpStatus = udpResult.status || udpResult;
        
        if (udpStatus === 'RUNNING' || udpStatus === 'ERROR') {
          // UDP successful, reset fallback counter
          this.fallbackAttempts = 0;
          logger.debug(`C3000 ${this.ip} - UDP status: ${udpStatus}`);
          return udpResult;
        }
        
        // UDP failed, increment fallback counter
        this.fallbackAttempts++;
        logger.warn(`C3000 ${this.ip} - UDP failed (${udpStatus}), trying HTTP fallback (attempt ${this.fallbackAttempts})`);
        
        // Try HTTP fallback
        const httpResult = await this.httpClient.getStatus();
        const httpStatus = httpResult.status || httpResult;
        
        if (httpStatus === 'RUNNING' || httpStatus === 'ERROR') {
          logger.info(`C3000 ${this.ip} - HTTP fallback successful: ${httpStatus}`);
          
          // If UDP fails too many times, switch back to HTTP as primary
          if (this.fallbackAttempts >= this.maxFallbackAttempts) {
            logger.info(`C3000 ${this.ip} - Switching back to HTTP as primary method after ${this.fallbackAttempts} UDP failures`);
            this.preferredMethod = 'HTTP';
            this.fallbackAttempts = 0;
          }
          
          return httpResult;
        }
        
        logger.error(`C3000 ${this.ip} - Both UDP and HTTP failed (UDP: ${udpStatus}, HTTP: ${httpStatus})`);
        return { status: 'UNREACHABLE', data: null };
      }
      
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Unexpected error in getStatus:`, error);
      return { status: 'UNREACHABLE', data: null };
    }
  }

  /**
   * Test both connection methods
   */
  async testConnection() {
    try {
      const httpTest = await this.httpClient.testConnection();
      const udpTest = await this.udpClient.testConnection();
      
      logger.info(`C3000 ${this.ip} - Connection test results: HTTP=${httpTest}, UDP=${udpTest}`);
      
      // If only one method works, set it as preferred
      if (httpTest && !udpTest) {
        this.preferredMethod = 'HTTP';
        logger.info(`C3000 ${this.ip} - Setting HTTP as preferred method (UDP not available)`);
      } else if (!httpTest && udpTest) {
        this.preferredMethod = 'UDP';
        logger.info(`C3000 ${this.ip} - Setting UDP as preferred method (HTTP not available)`);
      }
      
      return httpTest || udpTest;
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Connection test failed:`, error);
      return false;
    }
  }

  /**
   * Get current preferred communication method
   */
  getPreferredMethod() {
    return this.preferredMethod;
  }

  /**
   * Manually set preferred method
   */
  setPreferredMethod(method) {
    if (method === 'HTTP' || method === 'UDP') {
      this.preferredMethod = method;
      this.fallbackAttempts = 0;
      logger.info(`C3000 ${this.ip} - Preferred method manually set to ${method}`);
    } else {
      logger.error(`C3000 ${this.ip} - Invalid method: ${method}. Use 'HTTP' or 'UDP'`);
    }
  }

  /**
   * Reset fallback counter (useful for periodic resets)
   */
  resetFallbackCounter() {
    this.fallbackAttempts = 0;
  }

  /**
   * Get detailed status with T3 protocol fields
   */
  async getDetailedStatus() {
    try {
      // Try the preferred method first
      if (this.preferredMethod === 'HTTP') {
        const httpDetails = await this.httpClient.getDetailedStatus();
        if (httpDetails) {
          return httpDetails;
        }
        // Fallback to UDP if HTTP fails
        const udpDetails = await this.udpClient.getDetailedStatus();
        return udpDetails;
      } else {
        const udpDetails = await this.udpClient.getDetailedStatus();
        if (udpDetails) {
          return udpDetails;
        }
        // Fallback to HTTP if UDP fails
        const httpDetails = await this.httpClient.getDetailedStatus();
        return httpDetails;
      }
    } catch (error) {
      logger.error(`C3000 ${this.ip} - Error getting detailed status:`, error);
      return null;
    }
  }

  /**
   * Get connection statistics
   */
  getConnectionStats() {
    return {
      ip: this.ip,
      preferredMethod: this.preferredMethod,
      fallbackAttempts: this.fallbackAttempts,
      maxFallbackAttempts: this.maxFallbackAttempts
    };
  }
}

module.exports = C3000Client;
