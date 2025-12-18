require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const basicAuth = require('express-basic-auth');

// Import our modules
const {
  initializeDatabase,
  closeDatabase,
  getTrayDataByMachine,
  getAllMachineStatuses,
  getAllMachinesSessionStats,
  getSessionStats,
  getTrayVisitStats,
  getMostActiveTrays,
  closeAllOpenSessions,
  cleanupStaleDowntimeTracking,
  pool,
  logger
} = require('./db/database');
const statusRoutes = require('./routes/status');
const PollingService = require('./polling/poller');
const { getMaxWeightPerTray, getTrayWeightLimit, getTotalLoadCapacity } = require('./config/machineConfig');

// Create Express app
const app = express();
const PORT = process.env.PORT || 3001;

// Initialize polling service
const pollingService = new PollingService();

// Basic Auth configuration
const authUsers = {
  'admin': 'admin123'  // username: password
};

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Auth middleware function
const authMiddleware = basicAuth({
  users: authUsers,
  challenge: true,
  unauthorizedResponse: 'Unauthorized',
  realm: 'Machine Monitoring Dashboard'
});

// Apply auth to all routes except login and static files
app.use((req, res, next) => {
  // Skip auth for login page, static files, and auth endpoint
  if (req.path === '/login' ||
    req.path === '/auth/login' ||
    req.path.startsWith('/public/') ||
    req.path === '/favicon.ico') {
    return next();
  }
  // Apply basic auth for all other routes
  return authMiddleware(req, res, next);
});

// Request logging middleware
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path} - ${req.ip}`);
  next();
});

// Static files (for optional frontend)
app.use(express.static(path.join(__dirname, 'public')));

// Simple login page
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Simple login endpoint
app.post('/auth/login', basicAuth({
  users: authUsers,
  challenge: false,
  unauthorizedResponse: 'Invalid credentials'
}), (req, res) => {
  res.redirect('/');
});

// API Routes
app.use('/api/status', statusRoutes);

// Root endpoint - Protected dashboard
app.get('/', authMiddleware, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    service: 'Machine Monitoring Backend',
    version: '1.0.0',
    description: 'Node.js backend service for monitoring C2000 and C3000 machines',
    endpoints: {
      'GET /': 'Machine Monitoring Dashboard (UI)',
      'GET /api': 'API information',
      'GET /api/status': 'Get all machine statuses (detailed)',
      'GET /api/status/simple': 'Get all machine statuses (simple format)',
      'GET /api/status/:machineId': 'Get specific machine status',
      'GET /api/status/summary': 'Get status summary by machine type',
      'GET /api/status/health/check': 'Health check endpoint',
      'GET /api/polling/status': 'Get polling service status',
      'POST /api/polling/trigger': 'Manually trigger polling cycle',
      'POST /api/polling/start': 'Start polling service',
      'POST /api/polling/stop': 'Stop polling service'
    },
    timestamp: new Date().toISOString()
  });
});

// Polling control endpoints
app.get('/api/polling/status', (req, res) => {
  try {
    const pollingStatus = pollingService.getPollingStatus();
    const healthStatus = pollingService.getHealthStatus();

    res.json({
      success: true,
      polling: pollingStatus,
      health: healthStatus,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error getting polling status:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get polling status',
      timestamp: new Date().toISOString()
    });
  }
});

app.post('/api/polling/trigger', async (req, res) => {
  try {
    logger.info('Manual polling trigger requested');
    const results = await pollingService.triggerPoll();

    if (results) {
      res.json({
        success: true,
        message: 'Polling cycle triggered successfully',
        results: results,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Failed to trigger polling cycle',
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    logger.error('Error triggering manual poll:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to trigger polling cycle',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.post('/api/polling/start', async (req, res) => {
  try {
    logger.info('Polling start requested');
    const started = await pollingService.start();

    if (started) {
      res.json({
        success: true,
        message: 'Polling service started successfully with immediate initial poll',
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(400).json({
        success: false,
        error: 'Failed to start polling service',
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    logger.error('Error starting polling:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to start polling service',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.post('/api/polling/stop', (req, res) => {
  try {
    logger.info('Polling stop requested');
    const stopped = pollingService.stop();

    if (stopped) {
      res.json({
        success: true,
        message: 'Polling service stopped successfully',
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(400).json({
        success: false,
        error: 'Polling service was not running',
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    logger.error('Error stopping polling:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to stop polling service',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Machine management endpoints
app.post('/api/machines', (req, res) => {
  try {
    const { machineId, machineType, ip, port } = req.body;

    if (!machineId || !machineType || !ip) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: machineId, machineType, ip',
        timestamp: new Date().toISOString()
      });
    }

    const added = pollingService.addMachine(machineId, machineType, ip, port);

    if (added) {
      res.json({
        success: true,
        message: `Machine ${machineId} added successfully`,
        machine: { machineId, machineType, ip, port },
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(400).json({
        success: false,
        error: `Failed to add machine ${machineId}`,
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    logger.error('Error adding machine:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to add machine',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.delete('/api/machines/:machineId', (req, res) => {
  try {
    const { machineId } = req.params;
    const removed = pollingService.removeMachine(machineId);

    if (removed) {
      res.json({
        success: true,
        message: `Machine ${machineId} removed successfully`,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(404).json({
        success: false,
        error: `Machine ${machineId} not found`,
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    logger.error('Error removing machine:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to remove machine',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Tray data endpoint - Enhanced with visit statistics and load capacity metrics
app.get('/api/tray/:machineId', async (req, res) => {
  try {
    const { machineId } = req.params;
    const trayData = await getTrayDataByMachine(machineId);

    // Get machine-specific weight limit from centralized config
    const maxWeightPerTray = getMaxWeightPerTray(machineId);

    // Get machine total_trays from status to calculate total load capacity
    const machines = await getAllMachineStatuses(false);
    const machine = machines.find(m => m.machine_id === machineId);
    let totalTrays = machine?.total_trays || 0;

    // If total_trays is not available, use max tray number from tray data
    if (totalTrays === 0 && trayData.length > 0) {
      totalTrays = Math.max(...trayData.map(t => parseInt(t.tray_number) || 0));
    }

    // Calculate total load capacity using the same logic as status.js
    const totalLoadCapacity = totalTrays > 0 ? getTotalLoadCapacity(machineId, totalTrays) : 0;

    // Calculate occupied load from actual tray data
    const occupiedLoadCapacity = trayData.reduce((sum, tray) => sum + (parseFloat(tray.weight) || 0), 0);

    // Calculate available and utilization
    const availableLoadCapacity = Math.max(0, totalLoadCapacity - occupiedLoadCapacity);
    const loadUtilizationPercentage = totalLoadCapacity > 0
      ? Math.round((occupiedLoadCapacity / totalLoadCapacity) * 100)
      : 0;

    // Enhance each tray with visit statistics and per-tray weight limits
    const enhancedTrayData = await Promise.all(
      trayData.map(async (tray) => {
        const stats = await getTrayVisitStats(machineId, tray.tray_number);
        const trayWeightLimit = getTrayWeightLimit(machineId, tray.tray_number);
        return {
          ...tray,
          all_time_visits: parseInt(stats.all_time_visits) || 0,
          today_visits: parseInt(stats.today_visits) || 0,
          last_visit: stats.last_visit,
          avg_duration_seconds: stats.avg_duration_seconds ? Math.round(stats.avg_duration_seconds) : null,
          max_weight: trayWeightLimit
        };
      })
    );

    res.json({
      success: true,
      machineId: machineId,
      trayData: enhancedTrayData,
      count: enhancedTrayData.length,
      max_weight_per_tray: maxWeightPerTray,
      // Load capacity metrics (same calculation as main status endpoint)
      total_trays: totalTrays,
      total_load_capacity: Math.round(totalLoadCapacity),
      occupied_load_capacity: Math.round(occupiedLoadCapacity),
      available_load_capacity: Math.round(availableLoadCapacity),
      load_utilization_percentage: loadUtilizationPercentage,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error fetching tray data for ${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch tray data',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Get visit statistics for a specific tray
app.get('/api/tray/:machineId/:trayNumber/stats', async (req, res) => {
  try {
    const { machineId, trayNumber } = req.params;
    const stats = await getTrayVisitStats(machineId, parseInt(trayNumber));

    res.json({
      success: true,
      machineId: machineId,
      trayNumber: parseInt(trayNumber),
      stats: {
        all_time_visits: parseInt(stats.all_time_visits) || 0,
        today_visits: parseInt(stats.today_visits) || 0,
        last_visit: stats.last_visit,
        avg_duration_seconds: stats.avg_duration_seconds ? Math.round(stats.avg_duration_seconds) : null
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error fetching tray stats for ${req.params.machineId}/${req.params.trayNumber}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch tray statistics',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Get ALL tray details for a machine (from inventory scan) - USING EXISTING tray_data TABLE ONLY
app.get('/api/tray/:machineId/all-details', async (req, res) => {
  try {
    const { machineId } = req.params;

    // Get tray data from existing table (just like your current approach)
    const query = `
      SELECT tray_number, height, weight, last_updated
      FROM tray_data
      WHERE machine_id = $1
      ORDER BY tray_number
    `;

    const result = await pool.query(query, [machineId]);

    res.json({
      success: true,
      machineId,
      count: result.rows.length,
      trayDetails: result.rows,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error(`Error fetching tray details for ${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch tray details',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Get tray scan history for a machine
app.get('/api/tray/:machineId/scan-history', async (req, res) => {
  try {
    const { machineId } = req.params;
    const query = `
      SELECT * FROM tray_scan_history 
      WHERE machine_id = $1 
      ORDER BY started_at DESC 
      LIMIT 10
    `;

    const result = await pool.query(query, [machineId]);

    res.json({
      success: true,
      machineId,
      count: result.rows.length,
      history: result.rows,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error(`Error fetching scan history for ${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch scan history',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Get most active trays for a machine
app.get('/api/tray/:machineId/top', async (req, res) => {
  try {
    const { machineId } = req.params;
    const limit = parseInt(req.query.limit) || 10;
    const topTrays = await getMostActiveTrays(machineId, limit);

    res.json({
      success: true,
      machineId: machineId,
      topTrays: topTrays,
      count: topTrays.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error fetching top trays for ${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch top trays',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Session stats endpoint - Get uptime/downtime for all machines within date range
app.get('/api/sessions/stats', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters',
        message: 'startDate and endDate query parameters are required',
        timestamp: new Date().toISOString()
      });
    }

    const stats = await getAllMachinesSessionStats(
      new Date(startDate),
      new Date(endDate)
    );

    res.json({
      success: true,
      startDate: startDate,
      endDate: endDate,
      machineStats: stats,
      count: stats.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching session stats:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch session stats',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Session stats endpoint - Get uptime/downtime for a specific machine within date range
app.get('/api/session-stats/:machineId', async (req, res) => {
  try {
    const { machineId } = req.params;
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters',
        message: 'startDate and endDate query parameters are required',
        timestamp: new Date().toISOString()
      });
    }

    const stats = await getSessionStats(
      machineId,
      new Date(startDate),
      new Date(endDate)
    );

    res.json({
      success: true,
      machine_id: machineId,
      startDate: startDate,
      endDate: endDate,
      uptime_seconds: stats.uptime_seconds || 0,
      downtime_seconds: stats.downtime_seconds || 0,
      running_sessions: stats.running_sessions || 0,
      error_sessions: stats.error_sessions || 0,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error fetching session stats for ${req.params.machineId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch session stats',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    timestamp: new Date().toISOString()
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });
});

// Graceful shutdown handling
process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down gracefully...');

  // Stop polling
  pollingService.stop();

  // Close all open sessions to prevent false downtime counting
  await closeAllOpenSessions();

  // Close database connections
  await closeDatabase();

  // Close server
  if (server) {
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
});

process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down gracefully...');

  // Stop polling
  pollingService.stop();

  // Close all open sessions to prevent false downtime counting
  await closeAllOpenSessions();

  // Close database connections
  await closeDatabase();

  // Close server
  if (server) {
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
});

// Initialize and start server
async function startServer() {
  try {
    // Initialize database
    logger.info('Initializing database...');
    await initializeDatabase();

    // Clean up any stale downtime tracking from previous crashes/shutdowns
    logger.info('Cleaning up stale downtime tracking...');
    await cleanupStaleDowntimeTracking();

    // Initialize polling service
    logger.info('Initializing polling service...');
    await pollingService.initialize();

    // Start the server
    const server = app.listen(PORT, () => {
      logger.info(`Machine Monitoring Backend started on port ${PORT}`);
      logger.info(`API available at: http://localhost:${PORT}/api/status`);
      logger.info(`Health check at: http://localhost:${PORT}/api/status/health/check`);
    });

    // Start polling immediately for instant data availability
    logger.info('Starting automatic polling...');
    await pollingService.start();

    return server;

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Start the server
let server;
startServer().then(serverInstance => {
  server = serverInstance;
});

module.exports = app;
