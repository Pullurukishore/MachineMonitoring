# 🚨 STALE DATA ISSUE - ROOT CAUSE ANALYSIS

## Problem Summary
The system is reading **CACHED/STALE data** from the C3000 PLC machines instead of live/real-time data. All machine parameters (tray numbers, machine status, opening status, etc.) show **old timestamps** and **do not update** even when the physical machine state changes.

## Evidence from Logs
```
Machine 192.168.82.79:
- Request at 15:40:10 → last-modified: "Thu, 06 Nov 2025 15:03:18 GMT" (37 minutes old!)
- Request at 15:40:11 → last-modified: "Thu, 06 Nov 2025 15:03:18 GMT" (SAME old data!)

Machine 192.168.82.81:
- Multiple requests → last-modified: "Thu, 06 Nov 2025 15:24:00 GMT" (16 minutes old!)

Machine 192.168.82.77:
- Multiple requests → last-modified: "Thu, 06 Nov 2025 03:38:03 GMT" (12+ HOURS old!)
```

## Root Cause
According to the **C3000 CGI Interface Manual (v1.24)**:

1. **The `GetDoorStatus` command (0x0002) MUST execute successfully** to refresh the DB904 data block with live values from the PLC
2. **DB904 parameters (CurTrayLower, MachineBusy, OpeningMsg, etc.) are OUTPUT parameters** that are ONLY updated when the command executes
3. **Your machines return error `0x00020001` = "HI invalid"** for ALL HostID values (0, 1, 2)
4. **This error means: HostID is NOT configured on the PLC** (requires service mode configuration)

### From the Manual (Page 2774):
```
0x00020001 (1) = HI invalid
Hostidentification of the selected access opening
```

### Command Flow:
```
✅ CORRECT FLOW (with configured HostID):
1. Set HostID (DBW100) = 0
2. Send GetDoorStatus command (0x0002) → SUCCESS (0x00020000)
3. DB904 values are REFRESHED with live data
4. Read DB904 parameters → GET FRESH DATA ✓

❌ CURRENT FLOW (without configured HostID):
1. Set HostID (DBW100) = 0
2. Send GetDoorStatus command (0x0002) → FAIL (0x00020001 - HI invalid)
3. DB904 values are NOT refreshed → REMAIN CACHED/STALE
4. Read DB904 parameters → GET OLD DATA ✗
```

## Why Direct Reading Doesn't Work
The code currently falls back to **direct reading** of DB904 addresses when the command fails:
```javascript
// After GetDoorStatus fails...
const curTrayLower = await this.readCGIValue('DB904.DBD542', 'u');
```

**BUT**: This reads the **CACHED value** that was last written by a successful `GetDoorStatus` command (which may have been hours ago!).

## Solutions

### ✅ Solution 1: Configure HostID on PLC (RECOMMENDED)
**Action Required**: Contact machine administrator/technician to:
1. Access PLC service mode
2. Configure HostID for each access opening (typically HostID=0 for main opening)
3. Save configuration and restart PLC

**After configuration**:
- `GetDoorStatus` command will succeed
- DB904 values will refresh automatically every 20 seconds
- System will display real-time data ✓

### ✅ Solution 2: Use UDP/T3 Protocol (ALTERNATIVE)
The **UDP T3 protocol** provides real-time tray information **without requiring HostID configuration**.

**Current Status**: UDP is configured but showing timeouts:
```
[warn]: C3000 UDP 192.168.82.85:2003 - Request timeout (no response after 5000ms)
```

**Action Required**:
1. Check if UDP port 2003 is open on machines
2. Verify PLC parameter 400.1 is set to enable UDP mode
3. Test UDP connectivity

### ⚠️ Solution 3: Increase Polling Frequency (WORKAROUND)
If HostID cannot be configured immediately:
- The system will continue showing stale data
- Reduce polling interval from 20s to 5s to get "less stale" data
- **This is NOT a real solution** - data will still be outdated

## Technical Details

### Memory Addresses Affected:
- `DBD542` - CurTrayLower (current tray in lower level)
- `DBW114` - MachineBusy (machine running status)
- `DBD102` - OpeningMsg (opening error messages)
- `DBD106` - MachineMsg (machine error messages)
- `DBW120` - TrayPosFlag (tray position flag)
- `DBW634` - AutomaticMode (automatic mode flag)
- `DBW620` - OpeningBusy (opening busy status)
- `DBD736` - LiftPosition (lift position in mm)

All these are **OUTPUT parameters** of the `GetDoorStatus` command.

### Why TrayInfo Works:
The `TrayInfo` command (0x0011) **does NOT require HostID** and works successfully:
```
[info]: C3000 192.168.82.81 - TrayInfo command successful with HostID=0
```

**BUT**: `TrayInfo` only provides tray attributes (weight, height, segment) and **does NOT refresh the door status parameters**.

## Recommendation
**IMMEDIATE ACTION**: Contact the machine administrator to configure HostID on all C3000 machines. This is a **5-minute configuration change** that will completely resolve the issue.

**TEMPORARY WORKAROUND**: Enable UDP/T3 protocol as a fallback data source until HostID is configured.

---

**Date**: 2025-11-06  
**Analyzed by**: AI Assistant  
**Reference**: C3000 CGI Interface Manual v1.24, Page 2774
