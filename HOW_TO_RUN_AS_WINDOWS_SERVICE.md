# How to Run Machine Monitoring as Windows Service

This guide explains how to install, configure, and manage the Machine Monitoring system as a Windows service that starts automatically.

## Prerequisites

- Windows Server or Windows 10/11
- Node.js installed
- Administrator privileges
- Machine Monitoring backend installed at `C:\Machine monitoring\backend`

## Installation Steps

### Step 1: Install node-windows Package

```powershell
cd "C:\Machine monitoring\backend"
npm install node-windows --save
```

### Step 2: Create Service Installation Script

Create file: `C:\Machine monitoring\backend\install-service.js`

```javascript
const Service = require('node-windows').Service;
const path = require('path');

// Create a new service object
const svc = new Service({
  name: 'Kardex Machine Monitoring',
  description: 'Kardex Machine Monitoring System - Monitors C2000 and C3000 machines',
  script: path.join(__dirname, 'server.js'),
  nodeOptions: [
    '--harmony',
    '--max_old_space_size=4096'
  ],
  env: [
    {
      name: "NODE_ENV",
      value: "production"
    },
    {
      name: "PORT",
      value: "5000"
    }
  ],
  workingDirectory: __dirname,
  allowServiceLogon: true
});

// Listen for the "install" event
svc.on('install', function() {
  console.log('✅ Service installed successfully!');
  console.log('Starting service...');
  svc.start();
});

svc.on('start', function() {
  console.log('✅ Service started successfully!');
  console.log('Service Name: Kardex Machine Monitoring');
  console.log('Status: Running');
  console.log('Startup Type: Automatic');
  console.log('\nYou can now close this window.');
});

svc.on('alreadyinstalled', function() {
  console.log('⚠️  Service is already installed.');
  console.log('To reinstall:');
  console.log('1. Run: node uninstall-service.js');
  console.log('2. Run: node install-service.js');
});

svc.on('error', function(err) {
  console.error('❌ Service installation error:', err);
});

// Install the service
console.log('Installing Kardex Machine Monitoring Service...');
svc.install();
```

### Step 3: Create Service Uninstallation Script

Create file: `C:\Machine monitoring\backend\uninstall-service.js`

```javascript
const Service = require('node-windows').Service;
const path = require('path');

// Create a new service object
const svc = new Service({
  name: 'Kardex Machine Monitoring',
  script: path.join(__dirname, 'server.js')
});

// Listen for the "uninstall" event
svc.on('uninstall', function() {
  console.log('✅ Service uninstalled successfully!');
  console.log('The service has been removed from Windows Services.');
});

svc.on('alreadyuninstalled', function() {
  console.log('⚠️  Service is not installed.');
});

svc.on('error', function(err) {
  console.error('❌ Service uninstallation error:', err);
});

// Uninstall the service
console.log('Uninstalling Kardex Machine Monitoring Service...');
svc.uninstall();
```

### Step 4: Install the Service

**Run as Administrator:**

```powershell
# Open PowerShell as Administrator
cd "C:\Machine monitoring\backend"

# Install the service
node install-service.js
```

**Expected Output:**
```
Installing Kardex Machine Monitoring Service...
✅ Service installed successfully!
Starting service...
✅ Service started successfully!
Service Name: Kardex Machine Monitoring
Status: Running
Startup Type: Automatic
```

## Service Management

### Check Service Status

```powershell
Get-Service -Name "Kardex Machine Monitoring"
```

**Output:**
```
Status   Name                           DisplayName
------   ----                           -----------
Running  Kardex Machine Monitoring      Kardex Machine Monitoring
```

### Start Service

```powershell
Start-Service -Name "Kardex Machine Monitoring"
```

### Stop Service

```powershell
Stop-Service -Name "Kardex Machine Monitoring"
```

### Restart Service

```powershell
Restart-Service -Name "Kardex Machine Monitoring"
```

### View Service Details

```powershell
Get-Service -Name "Kardex Machine Monitoring" | Format-List *
```

## Service Logs

### Log File Locations

The service creates log files in:
```
C:\ProgramData\Kardex Machine Monitoring\daemon\
```

**Log Files:**
- `kardex-machine-monitoring-out.log` - Standard output (info logs)
- `kardex-machine-monitoring-error.log` - Error logs

### View Recent Logs

**View last 50 lines of output log:**
```powershell
Get-Content "C:\ProgramData\Kardex Machine Monitoring\daemon\kardex-machine-monitoring-out.log" -Tail 50
```

**View last 50 lines of error log:**
```powershell
Get-Content "C:\ProgramData\Kardex Machine Monitoring\daemon\kardex-machine-monitoring-error.log" -Tail 50
```

**Monitor logs in real-time:**
```powershell
Get-Content "C:\ProgramData\Kardex Machine Monitoring\daemon\kardex-machine-monitoring-out.log" -Wait -Tail 20
```

## Windows Services Manager

### Open Services Manager

1. Press `Win + R`
2. Type `services.msc`
3. Press Enter
4. Find "Kardex Machine Monitoring"

### Service Properties

- **Name:** Kardex Machine Monitoring
- **Startup Type:** Automatic
- **Log On As:** Local System
- **Path:** `C:\Machine monitoring\backend\server.js`

### Change Startup Type

**Set to Automatic (Delayed Start):**
```powershell
Set-Service -Name "Kardex Machine Monitoring" -StartupType AutomaticDelayedStart
```

**Set to Manual:**
```powershell
Set-Service -Name "Kardex Machine Monitoring" -StartupType Manual
```

## Troubleshooting

### Service Won't Start

**1. Check if port 5000 is already in use:**
```powershell
netstat -ano | findstr :5000
```

**2. Check error logs:**
```powershell
Get-Content "C:\ProgramData\Kardex Machine Monitoring\daemon\kardex-machine-monitoring-error.log" -Tail 50
```

**3. Verify Node.js is installed:**
```powershell
node --version
```

**4. Check database connection:**
- Ensure PostgreSQL is running
- Verify `.env` file has correct database credentials

### Service Crashes on Startup

**Check for:**
- Missing `node_modules` - Run `npm install`
- Database connection issues - Check PostgreSQL
- Port conflicts - Change PORT in `.env`
- Missing `.env` file - Copy from `.env.example`

### Reinstall Service

```powershell
# Uninstall
node uninstall-service.js

# Wait 5 seconds
Start-Sleep -Seconds 5

# Reinstall
node install-service.js
```

### Service Logs Not Updating

The service uses Winston logger which writes to:
```
C:\Machine monitoring\backend\data\data.txt
```

**View application logs:**
```powershell
Get-Content "C:\Machine monitoring\backend\data\data.txt" -Tail 100
```

## Updating the Service

### When You Update Code

**Option 1: Restart Service (Quick)**
```powershell
Restart-Service -Name "Kardex Machine Monitoring"
```

**Option 2: Reinstall Service (If script changed)**
```powershell
# Stop service
Stop-Service -Name "Kardex Machine Monitoring"

# Uninstall
node uninstall-service.js

# Install dependencies (if package.json changed)
npm install

# Reinstall service
node install-service.js
```

## Uninstalling the Service

### Complete Removal

```powershell
# Run as Administrator
cd "C:\Machine monitoring\backend"

# Uninstall service
node uninstall-service.js

# Optional: Remove log files
Remove-Item "C:\ProgramData\Kardex Machine Monitoring" -Recurse -Force
```

## Auto-Start on Windows Boot

The service is configured to start automatically when Windows boots.

**Verify auto-start:**
```powershell
Get-Service -Name "Kardex Machine Monitoring" | Select-Object Name, StartType, Status
```

**Expected Output:**
```
Name                          StartType Status
----                          --------- ------
Kardex Machine Monitoring     Automatic Running
```

## Monitoring Service Health

### Create Health Check Script

Create file: `check-service-health.ps1`

```powershell
# Check if service is running
$service = Get-Service -Name "Kardex Machine Monitoring" -ErrorAction SilentlyContinue

if ($service -eq $null) {
    Write-Host "❌ Service is not installed" -ForegroundColor Red
    exit 1
}

if ($service.Status -eq "Running") {
    Write-Host "✅ Service is running" -ForegroundColor Green
    
    # Check if API is responding
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:5000/api/status/health/check" -TimeoutSec 5
        if ($response.StatusCode -eq 200) {
            Write-Host "✅ API is responding" -ForegroundColor Green
        }
    } catch {
        Write-Host "⚠️  Service running but API not responding" -ForegroundColor Yellow
    }
} else {
    Write-Host "❌ Service is $($service.Status)" -ForegroundColor Red
    Write-Host "Attempting to start service..."
    Start-Service -Name "Kardex Machine Monitoring"
}
```

**Run health check:**
```powershell
.\check-service-health.ps1
```

## Best Practices

### 1. Regular Monitoring
- Check service status daily
- Monitor log files for errors
- Set up alerts for service failures

### 2. Backup Before Updates
```powershell
# Backup database
pg_dump -U postgres -d machine_monitoring > backup.sql

# Backup code
Copy-Item "C:\Machine monitoring\backend" "C:\Machine monitoring\backup" -Recurse
```

### 3. Graceful Restarts
```powershell
# Always use Restart-Service (not Stop then Start)
Restart-Service -Name "Kardex Machine Monitoring"
```

### 4. Log Rotation
The service logs can grow large. Consider rotating them:
```powershell
# Archive old logs
$date = Get-Date -Format "yyyy-MM-dd"
Move-Item "C:\ProgramData\Kardex Machine Monitoring\daemon\*.log" "C:\Logs\Archive\$date\"
```

## Security Considerations

### Service Account
By default, the service runs as **Local System**. For production:

1. Create dedicated service account
2. Grant minimum required permissions
3. Configure service to use this account

### Firewall Rules
```powershell
# Allow port 5000 (if needed)
New-NetFirewallRule -DisplayName "Kardex Monitoring" -Direction Inbound -LocalPort 5000 -Protocol TCP -Action Allow
```

## Support

### Common Commands Reference

```powershell
# Status
Get-Service -Name "Kardex Machine Monitoring"

# Start
Start-Service -Name "Kardex Machine Monitoring"

# Stop
Stop-Service -Name "Kardex Machine Monitoring"

# Restart
Restart-Service -Name "Kardex Machine Monitoring"

# View logs
Get-Content "C:\Machine monitoring\backend\data\data.txt" -Tail 50

# Check API
Invoke-WebRequest -Uri "http://localhost:5000/api/status/health/check"
```

### Getting Help

If you encounter issues:
1. Check error logs
2. Verify database connection
3. Ensure port 5000 is available
4. Review service configuration
5. Check Windows Event Viewer (Application logs)

---

**Service successfully configured! The Machine Monitoring system will now start automatically with Windows.** ✅
