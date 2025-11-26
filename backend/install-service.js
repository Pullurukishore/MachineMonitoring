/**
 * Windows Service Installer for Machine Monitoring Backend
 * Run this script to install the backend as a Windows service
 * Usage: node install-service.js
 */

const Service = require('node-windows').Service;
const path = require('path');

// Create a new service object
const svc = new Service({
  name: 'Kardex Machine Monitoring',
  description: 'Real-time monitoring service for Kardex C2000 and C3000 machines',
  script: path.join(__dirname, 'server.js'),
  nodeOptions: [
    '--harmony',
    '--max_old_space_size=4096'
  ],
  env: [
    {
      name: "NODE_ENV",
      value: "production"
    }
  ],
  // Restart service on failure
  wait: 2,
  grow: 0.5,
  maxRestarts: 3
});

// Listen for the "install" event, which indicates the process is available as a service.
svc.on('install', function() {
  console.log('✅ Service installed successfully!');
  console.log('📝 Service Name: Kardex Machine Monitoring');
  console.log('🔧 Starting service...');
  svc.start();
});

// Listen for service start
svc.on('start', function() {
  console.log('✅ Service started successfully!');
  console.log('');
  console.log('🎉 Machine Monitoring service is now running!');
  console.log('');
  console.log('📊 Dashboard: http://localhost:3006');
  console.log('🔌 API: http://localhost:3006/api/status');
  console.log('');
  console.log('To manage the service:');
  console.log('  - Open Services (services.msc)');
  console.log('  - Find "Kardex Machine Monitoring"');
  console.log('  - Right-click to Stop, Start, or Restart');
  console.log('');
  console.log('To uninstall: node uninstall-service.js');
});

// Listen for errors
svc.on('error', function(err) {
  console.error('❌ Service error:', err);
});

// Check if already installed
svc.on('alreadyinstalled', function() {
  console.log('⚠️  Service is already installed!');
  console.log('');
  console.log('To reinstall:');
  console.log('  1. Run: node uninstall-service.js');
  console.log('  2. Wait for uninstall to complete');
  console.log('  3. Run: node install-service.js');
});

// Install the service
console.log('🔧 Installing Kardex Machine Monitoring as Windows service...');
console.log('📁 Service script:', path.join(__dirname, 'server.js'));
console.log('');
svc.install();
