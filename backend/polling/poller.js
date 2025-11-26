const { MachineManager, MACHINE_STATUS } = require('../manager/MachineManager');
const { logger, getActiveMachineIds, markMachinesInactive, markMachinesActive } = require('../db/database');

class PollingService {
  constructor() {
    this.machineManager = new MachineManager();
    this.isInitialized = false;
  }

  /**
   * Initialize the polling service with machine configurations
   */
  async initialize() {
    try {
      logger.info('Initializing polling service...');
      
      // Configure machines based on production requirements:
      // Total Machines: 6 (5 × C3000, 1 × C2000)
      
      // Add C3000 machines (5 machines)
      // Production configuration - update IPs to match your actual network
      const c3000Machines = [
        { id: 'Store Shuttle XP 004', ip: '192.168.82.77', serialNo: '10009193/001' },
        { id: 'Store Shuttle XP 005', ip: '192.168.82.79', serialNo: '10009175/001' },
        { id: 'Store Shuttle XP 006', ip: '192.168.82.81', serialNo: '10009183/001' },
         { id: 'TRD Shuttle XP 001', ip: '192.168.82.85', serialNo: '11004677/001' },
        { id: 'AFM Shuttle XP 007', ip: '192.168.82.83', serialNo: '11004678/001' }
      ];
      
      // Add C2000 machine (1 machine)
      // ✅ CONFIRMED WORKING: UDP port 2003 (machine listens here for requests)
      // Send W command to port 2003, machine responds
      const c2000Machines = [
         { id: 'Store Shuttle XP 002', ip: '192.168.82.76', port: 2003, serialNo: '06006940/001' }  // UDP port 2003 (request port)
      ];
      
      // Add C3000 machines
      for (const machine of c3000Machines) {
        const success = this.machineManager.addMachine(
          machine.id, 
          'C3000', 
          machine.ip, 
          80, // HTTP port for C3000
          machine.serialNo
        );
        
        if (!success) {
          logger.error(`Failed to add machine ${machine.id}`);
        }
      }
      
      // Add C2000 machines
      for (const machine of c2000Machines) {
        const success = this.machineManager.addMachine(
          machine.id, 
          'C2000', 
          machine.ip, 
          machine.port || 9003, // TCP port 9003 for Remote Monitoring
          machine.serialNo
        );
        
        if (!success) {
          logger.error(`Failed to add machine ${machine.id}`);
        }
      }
      
      
      logger.info(`Initialized with ${this.machineManager.getAllMachines().length} machines`);
      
      // Sync machine lifecycle - mark old machines as inactive
      await this.syncMachineLifecycle();
      
      // Restore tray states from database to prevent duplicate counting on restart
      await this.machineManager.initializeTrayStates();
      
      this.isInitialized = true;
      
      return true;
    } catch (error) {
      logger.error('Error initializing polling service:', error);
      return false;
    }
  }

  /**
   * Initialize with custom machine configuration
   */
  async initializeWithConfig(machineConfig) {
    try {
      logger.info('Initializing polling service with custom configuration...');
      
      for (const config of machineConfig) {
        const success = this.machineManager.addMachine(
          config.machineId,
          config.machineType,
          config.ip,
          config.port
        );
        
        if (!success) {
          logger.error(`Failed to add machine ${config.machineId}`);
        }
      }
      
      logger.info(`Initialized with ${this.machineManager.getAllMachines().length} machines`);
      
      // Restore tray states from database to prevent duplicate counting on restart
      await this.machineManager.initializeTrayStates();
      
      this.isInitialized = true;
      
      return true;
    } catch (error) {
      logger.error('Error initializing polling service with config:', error);
      return false;
    }
  }

  /**
   * Start the polling service
   */
  async start() {
    if (!this.isInitialized) {
      logger.error('Polling service not initialized. Call initialize() first.');
      return false;
    }

    try {
      logger.info('Starting polling service...');
      
      // Test connections first
      const connectionResults = await this.machineManager.testAllConnections();
      const connectedCount = connectionResults.filter(r => r.connected).length;
      
      if (connectedCount === 0) {
        logger.warn('No machines are reachable. Starting polling anyway...');
      } else {
        logger.info(`${connectedCount}/${connectionResults.length} machines are reachable`);
      }
      
      // Start automatic polling with immediate first poll
      const started = await this.machineManager.startPolling();
      
      if (started) {
        logger.info('Polling service started successfully with immediate initial poll');
        return true;
      } else {
        logger.error('Failed to start polling service');
        return false;
      }
      
    } catch (error) {
      logger.error('Error starting polling service:', error);
      return false;
    }
  }

  /**
   * Stop the polling service
   */
  stop() {
    try {
      logger.info('Stopping polling service...');
      const stopped = this.machineManager.stopPolling();
      
      if (stopped) {
        logger.info('Polling service stopped successfully');
        return true;
      } else {
        logger.warn('Polling service was not running');
        return false;
      }
      
    } catch (error) {
      logger.error('Error stopping polling service:', error);
      return false;
    }
  }

  /**
   * Get machine manager instance
   */
  getMachineManager() {
    return this.machineManager;
  }

  /**
   * Get all machine statuses
   */
  getAllMachineStatuses() {
    return this.machineManager.getAllMachines();
  }

  /**
   * Get polling status
   */
  getPollingStatus() {
    return this.machineManager.getPollingStatus();
  }

  /**
   * Manually trigger a polling cycle
   */
  async triggerPoll() {
    if (!this.isInitialized) {
      logger.error('Polling service not initialized');
      return null;
    }

    try {
      logger.info('Manually triggering polling cycle...');
      const results = await this.machineManager.pollAllMachines();
      return results;
    } catch (error) {
      logger.error('Error during manual polling:', error);
      return null;
    }
  }

  /**
   * Add a machine to monitoring
   */
  addMachine(machineId, machineType, ip, port) {
    return this.machineManager.addMachine(machineId, machineType, ip, port);
  }

  /**
   * Remove a machine from monitoring
   */
  removeMachine(machineId) {
    return this.machineManager.removeMachine(machineId);
  }

  /**
   * Test connection to a specific machine
   */
  async testMachineConnection(machineId) {
    const machine = this.machineManager.getMachine(machineId);
    if (!machine) {
      return { connected: false, error: 'Machine not found' };
    }

    try {
      const connected = await machine.client.testConnection();
      return { connected, machineId, type: machine.type, ip: machine.ip, port: machine.port };
    } catch (error) {
      return { connected: false, machineId, error: error.message };
    }
  }

  /**
   * Get service health status
   */
  getHealthStatus() {
    const machines = this.getAllMachineStatuses();
    const pollingStatus = this.getPollingStatus();
    
    const runningMachines = machines.filter(m => m.lastStatus === MACHINE_STATUS.RUNNING).length;
    const unreachableMachines = machines.filter(m => m.lastStatus === MACHINE_STATUS.UNREACHABLE).length;
    const errorMachines = machines.filter(m => m.lastStatus === MACHINE_STATUS.ERROR).length;
    const unknownMachines = machines.filter(m => m.lastStatus === MACHINE_STATUS.UNKNOWN).length;
    
    // Calculate overall health based on machine statuses
    let overallHealth;
    if (runningMachines > 0) {
      overallHealth = 'HEALTHY';
    } else if (errorMachines > 0) {
      overallHealth = 'CRITICAL';  // Machine errors are critical
    } else if (unreachableMachines > 0) {
      overallHealth = 'WARNING';   // Network issues are warnings
    } else {
      overallHealth = 'UNKNOWN';   // All machines unknown
    }
    
    return {
      isInitialized: this.isInitialized,
      isPolling: pollingStatus.isPolling,
      totalMachines: machines.length,
      runningMachines,
      unreachableMachines,
      errorMachines,
      unknownMachines,
      pollingInterval: pollingStatus.intervalMs,
      nextPollIn: pollingStatus.nextPollIn,
      overallHealth
    };
  }

  /**
   * Enterprise Machine Lifecycle Management
   * Synchronizes configured machines with database state
   */
  async syncMachineLifecycle() {
    try {
      // Get currently configured machine IDs
      const configuredMachines = this.machineManager.getAllMachines();
      const configuredIds = configuredMachines.map(m => m.machineId);
      
      // Get active machines from database
      const activeMachineIds = await getActiveMachineIds();
      
      // Find machines that are in DB but not in config (should be marked INACTIVE)
      const machinesToDeactivate = activeMachineIds.filter(id => !configuredIds.includes(id));
      
      if (machinesToDeactivate.length > 0) {
        logger.info(`Marking ${machinesToDeactivate.length} machines as INACTIVE: ${machinesToDeactivate.join(', ')}`);
        await markMachinesInactive(machinesToDeactivate);
      }
      
      logger.info(`Machine lifecycle sync completed. Active: ${configuredIds.length}, Deactivated: ${machinesToDeactivate.length}`);
      
    } catch (error) {
      logger.error('Error syncing machine lifecycle:', error);
      throw error;
    }
  }
}

module.exports = PollingService;
