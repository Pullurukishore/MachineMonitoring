# Safety Device & DriveTray Command - Complete Guide

**Question:** What happens when Safety Device is ON and I call DriveTray (request a tray)?

---

## 📊 Current Situation Analysis

### Your System Status:
You are currently in **MONITORING MODE ONLY**:
- ✅ You use `GetDoorStatus (0x0002)` - to read machine status
- ✅ You use `TrayInfo (0x0011)` - to read tray weight/height
- ❌ You **DO NOT** use `DriveTray (0x0003)` - to request trays

**This means you don't send tray request commands!**

---

## 🚨 Safety Device Field (from GetDoorStatus)

### What You Currently Monitor:

From your `GetDoorStatus (0x0002)` response, you read:

```javascript
SafetyDeviceOk: DBD122 (DWORD 32-bit)
```

**Manual States (Page 28):**
```
DBD122 = SafetyDeviceOk
0 = Safety device is not OK (PROBLEM!)
1 = Safety device is OK (SAFE to operate)
```

**Your Current Code:**
```javascript
// In C3000HTTPClient.js - GetDoorStatus response
detailedData.safety_device_ok = allValues.DBD122 === 1;  // true if safe, false if not
```

---

## ⚠️ What Happens When Safety Device is NOT OK?

### Scenario: Safety Device Active (SafetyDeviceOk = 0)

**If you send DriveTray (0x0003) command when SafetyDeviceOk = 0:**

### Expected Response from Manual:

The C3000 will likely return one of these responses:

#### Option 1: Function Not Possible (Most Likely)
```
Response: 0x0003FFFE (65534)
Meaning: Selected function momentarily not possible
```

#### Option 2: Robot Access Active (If configured)
```
Response: 0x0003001C (28)
Meaning: Robot access is active
```

#### Option 3: Access Opening Not Initialized
```
Response: 0x0003001B (27)
Meaning: Access opening not initialized
```

#### Option 4: Not in Automatic Mode
```
Response: 0x0003FFF7 (65527)
Meaning: Not in automatic mode
```

**Most Common:** The machine will return `0x0003FFFE` (function not possible) because the safety device prevents operation.

---

## 🎯 Complete DriveTray Error Codes

### All Possible Responses from DriveTray (0x0003):

| Response Code | Hex | Description | When It Happens |
|---------------|-----|-------------|-----------------|
| 0x00030000 | 0 | Success, no error | ✅ Tray request accepted |
| 0x00030001 | 1 | HI (Host ID) invalid | Wrong HostID set |
| 0x00030007 | 7 | LevelLower invalid | Invalid level parameter |
| 0x00030008 | 8 | LevelUpper invalid | Invalid level parameter |
| 0x00030009 | 9 | TrayLower & TrayUpper both valid | Both parameters sent |
| 0x0003000A | 10 | TrayLower not in tray table | Unknown tray number |
| 0x0003000B | 11 | TrayLower in table but not in machine | Tray removed/missing |
| 0x0003000C | 12 | TrayLower in other opening | Tray already at another opening |
| 0x0003000D | 13 | Other tray in opening | Opening occupied |
| 0x00030010 | 16 | TrayLower & TrayLift same number | Duplicate tray numbers |
| 0x00030011 | 17 | TrayUpper & TrayLift same number | Duplicate tray numbers |
| 0x00030012 | 18 | TrayLower requested by other opening | Already requested elsewhere |
| 0x00030013 | 19 | TrayUpper requested by other opening | Already requested elsewhere |
| 0x00030014 | 20 | TrayUpper not in tray table | Unknown tray number |
| 0x00030015 | 21 | TrayUpper in table but not in machine | Tray removed/missing |
| 0x00030016 | 22 | TrayUpper in other opening | Tray at another opening |
| 0x00030019 | 25 | Still executing last command | Machine busy |
| 0x0003001A | 26 | Invalid tray number | Tray number > 99999 |
| 0x0003001B | 27 | Access opening not initialized | **⚠️ SAFETY ISSUE** |
| 0x0003001C | 28 | Robot access active | **⚠️ SAFETY ISSUE** |
| 0x00030020 | 32 | Tray on level 0 is unknown | Unknown tray at pickup |
| 0x0003FFF7 | 65527 | Not in automatic mode | **⚠️ SAFETY ISSUE** |
| 0x0003FFF8 | 65528 | No CGI interface available | UDP mode active |
| 0x0003FFF9 | 65529 | Host function is busy | Another command running |
| 0x0003FFFA | 65530 | Fire alarm active | **🚨 EMERGENCY** |
| 0x0003FFFB | 65531 | Not in host menu (HMI) | **⚠️ SAFETY ISSUE** |
| 0x0003FFFC | 65532 | Unknown command | Invalid command |
| 0x0003FFFD | 65533 | Standby mode | Machine in standby |
| 0x0003FFFE | 65534 | Function not possible | **⚠️ SAFETY DEVICE** |
| 0x0003FFFF | 65535 | SERVICE mode active | Maintenance mode |

---

## 🔧 How to Implement DriveTray Command

### Step 1: Check Safety First (Using GetDoorStatus)

```javascript
async requestTray(trayNumber) {
  // First, get current status
  const status = await this.getStatus();
  
  // Check safety conditions
  if (!status.data.safety_device_ok) {
    return {
      success: false,
      error: 'Safety device not OK - cannot request tray'
    };
  }
  
  if (!status.data.unit_running) {
    return {
      success: false,
      error: 'Machine not running - cannot request tray'
    };
  }
  
  if (!status.data.automatic_mode) {
    return {
      success: false,
      error: 'Machine not in automatic mode - cannot request tray'
    };
  }
  
  // Proceed with DriveTray command...
}
```

### Step 2: Send DriveTray Command

```javascript
async driveTray(hostId, trayNumber, levelLower = null, levelUpper = null) {
  try {
    // Set HostID first
    await this.writeCGIValue('DB904.DBW100', hostId, 'u');
    
    // Write parameters to PLC
    await this.writeCGIValue('DB904.DBD104', trayNumber, 'u');  // TrayLower
    if (levelLower !== null) {
      await this.writeCGIValue('DB904.DBW108', levelLower, 'u');  // LevelLower
    }
    if (levelUpper !== null) {
      await this.writeCGIValue('DB904.DBW110', levelUpper, 'u');  // LevelUpper
    }
    
    // Send DriveTray command (0x0003)
    const responseCode = await this.sendCGICommand(0x0003, 'DriveTray');
    
    // Validate response
    const validation = this.validateCommandResponse(responseCode, 0x0003);
    
    return validation;
    
  } catch (error) {
    logger.error(`DriveTray error: ${error.message}`);
    return { success: false, error: error.message };
  }
}
```

### Step 3: Handle Response

```javascript
const result = await client.driveTray(0, 12345);

if (result.success) {
  console.log('✅ Tray 12345 requested successfully');
} else {
  console.error('❌ DriveTray failed:', result.error);
  
  // Check specific error codes
  if (result.error.includes('0x1c') || result.error.includes('28')) {
    console.error('⚠️ Robot access is active - wait for robot to finish');
  }
  if (result.error.includes('0xfffe') || result.error.includes('65534')) {
    console.error('⚠️ Function not possible - check safety device!');
  }
  if (result.error.includes('0xfffb') || result.error.includes('65531')) {
    console.error('⚠️ Machine not in host menu - check HMI');
  }
}
```

---

## 📊 Complete Flow Diagram

```
┌─────────────────────────────────────┐
│ 1. Application wants to request    │
│    tray #12345                      │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐
│ 2. Call GetDoorStatus (0x0002)     │
│    to check machine state           │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐
│ 3. Check SafetyDeviceOk (DBD122)   │
│    - If 0 → STOP (not safe)        │
│    - If 1 → Continue                │
└──────────────┬──────────────────────┘
               │
               ▼ (SafetyDeviceOk = 1)
┌─────────────────────────────────────┐
│ 4. Check other conditions:          │
│    - UnitRunning = 1 (true)         │
│    - AutomaticMode = 1 (true)       │
│    - MachineBusy = 0 (not busy)     │
└──────────────┬──────────────────────┘
               │
               ▼ (All checks pass)
┌─────────────────────────────────────┐
│ 5. Set HostID (DBW100) = 0          │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐
│ 6. Write TrayLower (DBD104) = 12345 │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐
│ 7. Send DriveTray command (0x0003)  │
│    to DBW2                           │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐
│ 8. Read response from DBD4          │
└──────────────┬──────────────────────┘
               │
               ▼
        ┌──────┴──────┐
        │             │
        ▼             ▼
┌──────────────┐  ┌──────────────────┐
│ 0x00030000   │  │ 0x0003xxxx       │
│ SUCCESS! ✅  │  │ ERROR! ❌        │
└──────────────┘  └─────┬────────────┘
                        │
                        ▼
              ┌─────────────────────┐
              │ Parse error code:   │
              │ - 0x1C → Robot      │
              │ - 0xFFFE → Safety   │
              │ - 0xFFFB → HMI      │
              │ - 0xFFFF → Service  │
              └─────────────────────┘
```

---

## 🎯 Summary: Your Question Answered

### Q: If Safety Device is ON, how will I get response when I call tray?

**A: You will receive one of these error responses:**

#### Most Likely Response:
```
Response Code: 0x0003FFFE (65534)
Error Message: "Function not possible"
Reason: Safety device prevents operation
```

#### How to Handle:
```javascript
// 1. BEFORE sending DriveTray, check SafetyDeviceOk field:
if (status.data.safety_device_ok === false) {
  // DON'T send DriveTray command!
  console.error('⚠️ Safety device not OK - cannot request tray');
  return;
}

// 2. IF you send DriveTray anyway, you'll get error response:
const result = await driveTray(0, 12345);
if (!result.success && result.error.includes('0xfffe')) {
  console.error('⚠️ Function not possible - safety device active');
}
```

---

## ⚠️ IMPORTANT: Your Current System

**You currently DO NOT implement DriveTray command!**

Your system is **MONITORING ONLY**:
- ✅ You read status (GetDoorStatus)
- ✅ You read tray info (TrayInfo)
- ❌ You DON'T control machine (DriveTray, RestoreTray)

**If you want to ADD tray control:**
1. Implement `driveTray()` method as shown above
2. Add all 30+ error codes to `getCommandErrorDescription()`
3. Add safety checks before sending commands
4. Handle all error responses properly

**For now, you only MONITOR safety_device_ok field and log it.**

---

## 📝 Quick Reference

### Safety-Related Fields (GetDoorStatus):
```javascript
safety_device_ok: DBD122  // 0 = NOT OK, 1 = OK
automatic_mode: DBD134     // 0 = Manual, 1 = Automatic
unit_running: DBW114       // 0 = Running, 1 = Busy
robot_access: DBD138       // 1 = Robot active
```

### Safety-Related Error Codes (DriveTray):
```
0x0003001B (27)   → Access opening not initialized
0x0003001C (28)   → Robot access active
0x0003FFF7 (65527) → Not in automatic mode
0x0003FFFB (65531) → Not in host menu
0x0003FFFE (65534) → Function not possible (SAFETY!)
0x0003FFFF (65535) → SERVICE mode
```

**Bottom Line:** Check `safety_device_ok = 1` BEFORE sending any control command!
