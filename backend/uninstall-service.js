/**
 * Windows Service Uninstaller for Machine Monitoring Backend
 * Run this script to uninstall the Windows service
 * Usage: node uninstall-service.js
 */

const Service = require('node-windows').Service;
const path = require('path');

// Create a new service object (must match install configuration)
const svc = new Service({
  name: 'Kardex Machine Monitoring',
  script: path.join(__dirname, 'server.js')
});

// Listen for the "uninstall" event
svc.on('uninstall', function() {
  console.log('✅ Service uninstalled successfully!');
  console.log('');
  console.log('The Machine Monitoring service has been removed.');
  console.log('To reinstall, run: node install-service.js');
});

// Listen for errors
svc.on('error', function(err) {
  console.error('❌ Uninstall error:', err);
});

// Check if service exists
svc.on('invalidinstallation', function() {
  console.log('ℹ️  Service is not installed.');
  console.log('Nothing to uninstall.');
});

// Uninstall the service
console.log('🔧 Uninstalling Kardex Machine Monitoring service...');
console.log('');
svc.uninstall();
