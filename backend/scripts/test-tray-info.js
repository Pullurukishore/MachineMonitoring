#!/usr/bin/env node

/**
 * Test script to call and return tray information from C3000 machine
 * Uses the existing C3000HTTPClient.getTrayInfo() method
 */

const C3000HTTPClient = require('../clients/C3000HTTPClient');
const logger = require('../utils/logger');

// Configuration - update these values for your machine
const MACHINE_IP = '192.168.1.100';  // Change to your C3000 IP
const TRAY_NUMBER = 1;              // Tray number to test (1-99999)

async function testTrayInfo() {
  console.log('=== C3000 Tray Info Test ===');
  console.log(`Machine IP: ${MACHINE_IP}`);
  console.log(`Tray Number: ${TRAY_NUMBER}`);
  console.log('');

  try {
    // Create client instance
    const client = new C3000HTTPClient(MACHINE_IP);
    
    console.log('Connecting to C3000 machine...');
    
    // Test getTrayInfo method
    console.log(`Calling getTrayInfo() for tray ${TRAY_NUMBER}...`);
    const trayInfo = await client.getTrayInfo(TRAY_NUMBER);
    
    console.log('');
    console.log('=== TRAY INFORMATION ===');
    console.log(`Tray Number: ${TRAY_NUMBER}`);
    console.log(`Weight: ${trayInfo.weight} kg`);
    console.log(`Height: ${trayInfo.height} mm`);
    console.log('');
    
    // Additional validation
    if (trayInfo.weight > 0) {
      console.log(`✅ Tray has weight: ${trayInfo.weight}kg`);
    } else {
      console.log(`⚠️  Tray weight is 0kg (empty or invalid)`);
    }
    
    if (trayInfo.height > 0) {
      console.log(`✅ Tray has height: ${trayInfo.height}mm (${trayInfo.height/25} steps)`);
    } else {
      console.log(`⚠️  Tray height is 0mm (empty or invalid)`);
    }
    
    // Test multiple trays if needed
    if (process.argv.includes('--multiple')) {
      console.log('\n=== TESTING MULTIPLE TRAYS ===');
      for (let i = 1; i <= 5; i++) {
        console.log(`\nTesting tray ${i}...`);
        const info = await client.getTrayInfo(i);
        console.log(`Tray ${i}: Weight=${info.weight}kg, Height=${info.height}mm`);
        
        // Small delay between requests
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    console.log('\n✅ Test completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Test failed:');
    console.error('Error:', error.message);
    
    if (error.message.includes('timeout')) {
      console.error('💡 Tip: Check network connection and machine IP');
      console.error('💡 Tip: Ensure C3000 web interface is accessible');
    } else if (error.message.includes('ECONNREFUSED')) {
      console.error('💡 Tip: Machine may be powered off or network blocked');
    } else if (error.message.includes('HostID')) {
      console.error('💡 Tip: Try different HostID values or check machine configuration');
    }
    
    process.exit(1);
  }
}

// Command line options
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: node test-tray-info.js [options]');
  console.log('');
  console.log('Options:');
  console.log('  --help, -h      Show this help message');
  console.log('  --multiple      Test multiple trays (1-5)');
  console.log('  --ip <IP>       Set machine IP address');
  console.log('  --tray <num>    Set tray number to test');
  console.log('');
  console.log('Examples:');
  console.log('  node test-tray-info.js');
  console.log('  node test-tray-info.js --ip 192.168.1.50 --tray 10');
  console.log('  node test-tray-info.js --multiple');
  process.exit(0);
}

// Parse command line arguments
if (process.argv.includes('--ip')) {
  const ipIndex = process.argv.indexOf('--ip');
  if (ipIndex + 1 < process.argv.length) {
    MACHINE_IP = process.argv[ipIndex + 1];
  }
}

if (process.argv.includes('--tray')) {
  const trayIndex = process.argv.indexOf('--tray');
  if (trayIndex + 1 < process.argv.length) {
    TRAY_NUMBER = parseInt(process.argv[trayIndex + 1]);
  }
}

// Run the test
testTrayInfo().catch(error => {
  console.error('Unhandled error:', error);
  process.exit(1);
});
