const express = require('express');
const { getAllMachineStatuses, checkDatabaseHealth, getTrayDataByMachine, getTrayDataByMachines, logger } = require('../db/database');
const { getMaxWeightPerTray, getTotalLoadCapacity } = require('../config/machineConfig');

const router = express.Router();

/**
 * Calculate load capacity metrics for a machine
 * @param {Object} machine - Machine data
 * @param {Array} trayData - Array of tray data with weights
 * @returns {Object} Load capacity metrics
 */
async function calculateLoadCapacity(machine, trayData = []) {
  // C2000 machines don't provide weight data, so skip load capacity calculations
  if (machine.machine_type === 'C2000') {
    return {
      total_load_capacity: 0,
      occupied_load_capacity: 0,
      available_load_capacity: 0,
      load_utilization_percentage: 0,
      trays_with_weight_data: 0,
      total_trays: 0,
      max_weight_per_tray: 0
    };
  }
  
  // Get machine-specific weight limit from centralized config
  const MAX_WEIGHT_PER_TRAY = getMaxWeightPerTray(machine.machine_id);
  
  // Use machine.total_trays if available, otherwise use actual tray count from database
  // This handles cases where machines are unreachable but we have historical tray data
  let totalTrays = machine.total_trays || 0;
  if (totalTrays === 0 && trayData.length > 0) {
    // Get the maximum tray number from the tray data to determine capacity
    totalTrays = Math.max(...trayData.map(tray => parseInt(tray.tray_number) || 0));
  }
  
  // FIX: Validate totalTrays to prevent overflow and corruption
  // Kardex sentinel values: 0x80000000 (2147483648) and similar MSB-set values (2147483648-2147483647)
  // Maximum realistic tray count for Kardex machines is typically < 1000
  const MAX_REALISTIC_TRAYS = 1000;
  const SENTINEL_MSB_THRESHOLD = 2147483648 - 1000; // 0x80000000 and nearby values
  
  if (totalTrays > MAX_REALISTIC_TRAYS || totalTrays < 0 || totalTrays >= SENTINEL_MSB_THRESHOLD) {
    logger.warn(`Invalid/sentinel tray count for ${machine.machine_id}: ${totalTrays} (0x${totalTrays.toString(16)}). Using tray data count: ${trayData.length}`);
    totalTrays = trayData.length || 0;
  }
  
  // PERFORMANCE FIX: Calculate total load capacity using centralized helper
  const totalLoadCapacity = (totalTrays > 0 && totalTrays <= MAX_REALISTIC_TRAYS)
    ? getTotalLoadCapacity(machine.machine_id, totalTrays)
    : 0;
  
  // Calculate occupied load capacity from actual tray weights
  const occupiedLoadCapacity = trayData.reduce((sum, tray) => {
    return sum + (parseFloat(tray.weight) || 0);
  }, 0);
  
  // Calculate available capacity
  const availableLoadCapacity = Math.max(0, totalLoadCapacity - occupiedLoadCapacity);
  
  // Calculate utilization percentage
  const utilizationPercentage = totalLoadCapacity > 0 
    ? Math.round((occupiedLoadCapacity / totalLoadCapacity) * 100) 
    : 0;
  
  // Count trays with weight data
  const traysWithData = trayData.filter(tray => (parseFloat(tray.weight) || 0) > 0).length;
  
  const result = {
    total_load_capacity: Math.round(totalLoadCapacity),
    occupied_load_capacity: Math.round(occupiedLoadCapacity),
    available_load_capacity: Math.round(availableLoadCapacity),
    load_utilization_percentage: utilizationPercentage,
    trays_with_weight_data: traysWithData,
    total_trays: totalTrays,
    max_weight_per_tray: MAX_WEIGHT_PER_TRAY
  };
  
  logger.debug(`calculateLoadCapacity result: ${JSON.stringify(result)}`);
  return result;
}

/**
 * GET /api/status - Get all machine statuses
 * Returns JSON array of all machines with their current status
 */
router.get('/', async (req, res) => {
  try {
    logger.debug('API request: GET /api/status');
    
    // Get all active machine statuses from database
    const machines = await getAllMachineStatuses(false); // Only active machines
    
    // PERFORMANCE FIX: Batch fetch all tray data in one query (eliminate N+1 problem)
    const machineIds = machines.map(m => m.machine_id);
    const trayDataMap = await getTrayDataByMachines(machineIds);
    
    // Format response according to requirements with full T3/CGI protocol data
    // Include load capacity calculations for each machine
    const formattedMachines = await Promise.all(machines.map(async machine => {
      // Get tray data from batch result
      let trayData = trayDataMap[machine.machine_id] || [];
      let loadCapacity = {};
      
      try {
        loadCapacity = await calculateLoadCapacity(machine, trayData);
        logger.debug(`✅ Load capacity for ${machine.machine_id}: total_trays=${machine.total_trays}, trayData.length=${trayData.length}, capacity=${JSON.stringify(loadCapacity)}`);
      } catch (error) {
        logger.warn(`Failed to calculate load capacity for ${machine.machine_id}:`, error.message);
        // Fallback calculation with no tray data
        loadCapacity = await calculateLoadCapacity(machine, []);
        logger.debug(`⚠️ Fallback load capacity for ${machine.machine_id}: total_trays=${machine.total_trays}, capacity=${JSON.stringify(loadCapacity)}`);
      }
      
      return {
        // Basic machine info
        machine_id: machine.machine_id,
        machine_type: machine.machine_type,
        ip: machine.ip,
        port: machine.port,
        serial_no: machine.serial_no,
        status: machine.status,
        last_updated: machine.last_updated,
        
        // T3 Protocol Data (from both C2000 and C3000 documentation)
        current_tray: machine.current_tray || 0,
        tray_position: machine.tray_position || 0,
        tray_depth: machine.tray_depth || 0,
        quantity: machine.quantity || 0,
        
        // System Status Indicators
        error_code: machine.error_code || '0000',
        unit_running: machine.unit_running || false,
        safety_device_ok: machine.safety_device_ok !== false,
        access_opening_active: machine.access_opening_active !== false,
        
        // Extended CGI fields
        tray_height: machine.tray_height || 0,
        current_weight: machine.current_weight || 0,
        lift_position: machine.lift_position || 0,
        opening_busy: machine.opening_busy || 0,
        status_msg: machine.status_msg || '0000',
        opening_msg: machine.opening_msg || 0,
        machine_msg: machine.machine_msg || 0,
        total_trays: machine.total_trays || 0,  // Machine capacity (C3000 only)
        
        // Load Capacity Metrics (Customer Requirement)
        ...loadCapacity,
        
        // Buffer Status (C2000 T3 Protocol)
        e1_buffer_access: machine.e1_buffer_access || false,
        e2_buffer_access: machine.e2_buffer_access || false,
        
        // Communication & Performance
        protocol_used: machine.protocol_used || 'UNKNOWN',
        response_time_ms: machine.response_time_ms || 0,
        consecutive_failures: machine.consecutive_failures || 0,
        
        // Operational Metrics
        current_uptime_seconds: machine.current_uptime_seconds || 0,
        total_uptime_seconds: machine.total_uptime_seconds || 0,
        current_downtime_seconds: machine.current_downtime_seconds || 0,
        total_downtime_seconds: machine.total_downtime_seconds || 0,
        operations_count: machine.operations_count || 0,
        
        // Session tracking
        last_status_change: machine.last_status_change,
        last_known_status: machine.last_known_status
      };
    }));
    
    // Add response metadata
    const response = {
      success: true,
      timestamp: new Date().toISOString(),
      total_machines: formattedMachines.length,
      running_count: formattedMachines.filter(m => m.status === 'RUNNING').length,
      unreachable_count: formattedMachines.filter(m => m.status === 'UNREACHABLE').length,
      error_count: formattedMachines.filter(m => m.status === 'ERROR').length,
      unknown_count: formattedMachines.filter(m => m.status === 'UNKNOWN').length,
      machines: formattedMachines
    };
    
    logger.debug(`API response: ${formattedMachines.length} machines returned`);
    res.json(response);
    
  } catch (error) {
    logger.error('Error in GET /api/status:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: 'Failed to retrieve machine statuses',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /api/status/simple - Get simplified machine statuses (as per requirements)
 * Returns simple JSON array format specified in requirements
 */
router.get('/simple', async (req, res) => {
  try {
    logger.debug('API request: GET /api/status/simple');
    
    // Get all active machine statuses from database
    const machines = await getAllMachineStatuses(false); // Only active machines
    
    // Format response exactly as specified in requirements
    const simpleMachines = machines.map(machine => ({
      machine_id: machine.machine_id,
      status: machine.status,
      last_updated: machine.last_updated
    }));
    
    logger.debug(`API response: ${simpleMachines.length} machines returned (simple format)`);
    res.json(simpleMachines);
    
  } catch (error) {
    logger.error('Error in GET /api/status/simple:', error);
    res.status(500).json({
      error: 'Failed to retrieve machine statuses',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /api/status/:machineId - Get specific machine status
 */
router.get('/:machineId', async (req, res) => {
  try {
    const { machineId } = req.params;
    logger.debug(`API request: GET /api/status/${machineId}`);
    
    // Get all ACTIVE machines and find the specific one
    const machines = await getAllMachineStatuses(false); // false = only active machines
    const machine = machines.find(m => m.machine_id === machineId);
    
    if (!machine) {
      logger.warn(`Machine ${machineId} not found`);
      return res.status(404).json({
        success: false,
        error: 'Machine not found',
        machine_id: machineId,
        timestamp: new Date().toISOString()
      });
    }
    
    const response = {
      success: true,
      machine_id: machine.machine_id,
      machine_type: machine.machine_type,
      ip: machine.ip,
      port: machine.port,
      status: machine.status,
      last_updated: machine.last_updated,
      timestamp: new Date().toISOString()
    };
    
    logger.debug(`API response: Machine ${machineId} status = ${machine.status}`);
    res.json(response);
    
  } catch (error) {
    logger.error(`Error in GET /api/status/${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: 'Failed to retrieve machine status',
      machine_id: req.params.machineId,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /api/status/health/check - Health check endpoint
 */
router.get('/health/check', async (req, res) => {
  try {
    logger.debug('API request: GET /api/status/health/check');
    
    // Check database health
    const dbHealthy = await checkDatabaseHealth();
    
    // Get basic statistics (only ACTIVE machines)
    const machines = await getAllMachineStatuses(false); // false = only active machines
    const runningCount = machines.filter(m => m.status === 'RUNNING').length;
    const unreachableCount = machines.filter(m => m.status === 'UNREACHABLE').length;
    const errorCount = machines.filter(m => m.status === 'ERROR').length;
    const unknownCount = machines.filter(m => m.status === 'UNKNOWN').length;
    
    const health = {
      success: true,
      service: 'Machine Monitoring Backend',
      status: dbHealthy ? 'HEALTHY' : 'UNHEALTHY',
      database: dbHealthy ? 'CONNECTED' : 'DISCONNECTED',
      timestamp: new Date().toISOString(),
      statistics: {
        total_machines: machines.length,
        running_machines: runningCount,
        unreachable_machines: unreachableCount,
        error_machines: errorCount,
        unknown_machines: unknownCount
      }
    };
    
    const statusCode = dbHealthy ? 200 : 503;
    res.status(statusCode).json(health);
    
  } catch (error) {
    logger.error('Error in GET /api/status/health/check:', error);
    res.status(503).json({
      success: false,
      service: 'Machine Monitoring Backend',
      status: 'UNHEALTHY',
      error: 'Health check failed',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /api/status/summary - Get status summary
 */
router.get('/summary', async (req, res) => {
  try {
    logger.debug('API request: GET /api/status/summary');
    
    const machines = await getAllMachineStatuses(false); // false = only active machines
    
    // Group by machine type
    const c2000Machines = machines.filter(m => m.machine_type === 'C2000');
    const c3000Machines = machines.filter(m => m.machine_type === 'C3000');
    
    const summary = {
      success: true,
      timestamp: new Date().toISOString(),
      overall: {
        total: machines.length,
        running: machines.filter(m => m.status === 'RUNNING').length,
        unreachable: machines.filter(m => m.status === 'UNREACHABLE').length,
        error: machines.filter(m => m.status === 'ERROR').length,
        unknown: machines.filter(m => m.status === 'UNKNOWN').length
      },
      by_type: {
        C2000: {
          total: c2000Machines.length,
          running: c2000Machines.filter(m => m.status === 'RUNNING').length,
          unreachable: c2000Machines.filter(m => m.status === 'UNREACHABLE').length,
          error: c2000Machines.filter(m => m.status === 'ERROR').length,
          unknown: c2000Machines.filter(m => m.status === 'UNKNOWN').length
        },
        C3000: {
          total: c3000Machines.length,
          running: c3000Machines.filter(m => m.status === 'RUNNING').length,
          unreachable: c3000Machines.filter(m => m.status === 'UNREACHABLE').length,
          error: c3000Machines.filter(m => m.status === 'ERROR').length,
          unknown: c3000Machines.filter(m => m.status === 'UNKNOWN').length
        }
      }
    };
    
    res.json(summary);
    
  } catch (error) {
    logger.error('Error in GET /api/status/summary:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve status summary',
      timestamp: new Date().toISOString()
    });
  }
});

module.exports = router;
