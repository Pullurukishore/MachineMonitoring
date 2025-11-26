/**
 * Test Machine Connections
 * 
 * This script tests connectivity to all configured machines
 * to help diagnose UNREACHABLE status issues.
 */

const http = require('http');
const dgram = require('dgram');
const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

// Machine configurations (from poller.js)
const machines = [
  { id: 'Store Shuttle XP 004', ip: '192.168.82.77', port: 80, type: 'C3000' },
  { id: 'Store Shuttle XP 005', ip: '192.168.82.79', port: 80, type: 'C3000' },
  { id: 'Store Shuttle XP 006', ip: '192.168.82.81', port: 80, type: 'C3000' },
  { id: 'TRD Shuttle XP 001', ip: '192.168.82.85', port: 80, type: 'C3000' },
  { id: 'AFM Shuttle XP 007', ip: '192.168.82.83', port: 80, type: 'C3000' },
  { id: 'Store Shuttle XP 002', ip: '192.168.82.76', port: 2003, type: 'C2000' }
];

// Test ping
async function testPing(ip) {
  try {
    const { stdout } = await execPromise(`ping -n 1 -w 1000 ${ip}`);
    return stdout.includes('Reply from') || stdout.includes('bytes=');
  } catch (error) {
    return false;
  }
}

// Test HTTP connection (C3000)
function testHTTP(ip, port) {
  return new Promise((resolve) => {
    const req = http.get({
      host: ip,
      port: port,
      path: '/cgi-bin/GetDoorStatus',
      timeout: 2000
    }, (res) => {
      resolve({ success: true, statusCode: res.statusCode });
    });
    
    req.on('error', (error) => {
      resolve({ success: false, error: error.code });
    });
    
    req.on('timeout', () => {
      req.destroy();
      resolve({ success: false, error: 'ETIMEDOUT' });
    });
  });
}

// Test UDP connection (C2000)
function testUDP(ip, port) {
  return new Promise((resolve) => {
    const client = dgram.createSocket('udp4');
    const message = Buffer.from('W');
    let responded = false;
    
    const timeout = setTimeout(() => {
      if (!responded) {
        client.close();
        resolve({ success: false, error: 'TIMEOUT' });
      }
    }, 2000);
    
    client.on('message', (msg) => {
      responded = true;
      clearTimeout(timeout);
      client.close();
      resolve({ success: true, response: msg.toString() });
    });
    
    client.on('error', (error) => {
      responded = true;
      clearTimeout(timeout);
      client.close();
      resolve({ success: false, error: error.code });
    });
    
    client.send(message, 0, message.length, port, ip);
  });
}

// Main test function
async function testAllMachines() {
  console.log('🔍 Testing Machine Connectivity\n');
  console.log('═'.repeat(80));
  
  for (const machine of machines) {
    console.log(`\n📡 ${machine.id} (${machine.type})`);
    console.log(`   IP: ${machine.ip}:${machine.port}`);
    console.log('   ─'.repeat(40));
    
    // Test 1: Ping
    process.stdout.write('   [1/2] Ping test... ');
    const pingResult = await testPing(machine.ip);
    if (pingResult) {
      console.log('✅ SUCCESS');
    } else {
      console.log('❌ FAILED (Machine may be offline or network unreachable)');
    }
    
    // Test 2: Protocol test
    if (machine.type === 'C3000') {
      process.stdout.write('   [2/2] HTTP test... ');
      const httpResult = await testHTTP(machine.ip, machine.port);
      if (httpResult.success) {
        console.log(`✅ SUCCESS (Status: ${httpResult.statusCode})`);
      } else {
        console.log(`❌ FAILED (${httpResult.error})`);
      }
    } else {
      process.stdout.write('   [2/2] UDP test... ');
      const udpResult = await testUDP(machine.ip, machine.port);
      if (udpResult.success) {
        console.log(`✅ SUCCESS (Response: ${udpResult.response.substring(0, 20)}...)`);
      } else {
        console.log(`❌ FAILED (${udpResult.error})`);
      }
    }
    
    // Summary
    const status = pingResult ? '🟢 Reachable' : '🔴 Unreachable';
    console.log(`   Status: ${status}`);
  }
  
  console.log('\n' + '═'.repeat(80));
  console.log('\n💡 Troubleshooting Tips:');
  console.log('   • If ping fails: Check if machines are powered on');
  console.log('   • If ping works but protocol fails: Check firewall/port settings');
  console.log('   • Verify your computer is on network 192.168.82.x');
  console.log('   • Check if machine IPs have changed\n');
}

// Run tests
testAllMachines().catch(err => {
  console.error('Error running tests:', err);
  process.exit(1);
});
