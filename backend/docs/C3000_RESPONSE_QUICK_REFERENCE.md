# C3000 CGI - Response Quick Reference

**Quick lookup for all possible responses and their meanings**

---

## 📊 Response Code Table

### Command Response (DBD4)

| Decimal | Hex | Binary | Command | Error | Meaning | Action |
|---------|-----|--------|---------|-------|---------|--------|
| **131072** | 0x00020000 | 0000 0002 0000 | GetDoorStatus (02) | Success (0000) | ✅ **SUCCESS** | Read data |
| **131073** | 0x00020001 | 0000 0002 0001 | GetDoorStatus (02) | HI Invalid (0001) | ❌ **HostID not set** | Run Step 0 |
| **131075** | 0x00020003 | 0000 0002 0003 | GetDoorStatus (02) | No Tray (0003) | ⚠️ **No tray at level** | Normal if idle |
| **131097** | 0x00020019 | 0000 0002 0019 | GetDoorStatus (02) | Busy (0019) | ⚠️ **Processing command** | Wait & retry |
| **196600** | 0x0002FFF8 | 0000 0002 FFF8 | GetDoorStatus (02) | No CGI (FFF8) | ❌ **CGI blocked** | Switch to UDP |
| **196607** | 0x0002FFFF | 0000 0002 FFFF | GetDoorStatus (02) | Service (FFFF) | ❌ **Service mode** | Exit service |
| **720896** | 0x000B0000 | 0000 000B 0000 | TrayInfo (11/0B) | Success (0000) | ✅ **SUCCESS** | Read weight/height |
| **720897** | 0x000B0001 | 0000 000B 0001 | TrayInfo (11/0B) | HI Invalid (0001) | ❌ **HostID not set** | Run Step 0 |
| **720899** | 0x000B0003 | 0000 000B 0003 | TrayInfo (11/0B) | No Tray (0003) | ❌ **No tray** | Don't read data |
| **0** | 0x00000000 | 0000 0000 0000 | None | None | ⚠️ **Stale/No command** | Send command first |

---

## 🔢 Data Value Ranges

### CurrentTray (DBD542)

| Value | Hex | Type | Meaning | Action |
|-------|-----|------|---------|--------|
| **0** | 0x00000000 | Clean | No tray (normalized) | ✅ Normal idle state |
| **1-99999** | 0x00000001-0x0001869F | Real | Tray number | ✅ Process tray data |
| **2147483648** | 0x80000000 | Sentinel | No valid data | Normalize to 0 |
| **2147483656** | 0x80000028 | Sentinel | No valid data | Normalize to 0 |
| **2147483686** | 0x80000046 | Sentinel | No valid data | Normalize to 0 |
| **2147483548-2147483748** | 0x80000000 ± 100 | Sentinel Range | No valid data | Normalize to 0 |

### MachineMsg (DBD106)

| Value | Hex | Meaning | Status | Action |
|-------|-----|---------|--------|--------|
| **0** | 0x0000 | No error | ✅ RUNNING | Continue |
| **1-65527** | 0x0001-0xFFF7 | Error code | ❌ ERROR | Check error code |
| **65528** | 0xFFF8 | CGI blocked | ❌ ERROR | Switch to UDP |
| **65530** | 0xFFFA | Fire alarm | 🚨 CRITICAL | Emergency! |
| **65535** | 0xFFFF | Service mode | ❌ ERROR | Exit service mode |

### MachineBusy (DBW114)

| Value | Hex | Meaning | Status |
|-------|-----|---------|--------|
| **0** | 0x00 | Idle/Running | ✅ RUNNING |
| **1** | 0x01 | Busy processing | ⚠️ BUSY |

### TrayPosFlag (DBW120)

| Value | Hex | Type | Meaning |
|-------|-----|------|---------|
| **0** | 0x00 | Normal | Not positioned (no tray) |
| **1** | 0x01 | Normal | Tray positioned |
| **32768** | 0x8000 | Sentinel | No valid data |
| **32769** | 0x8001 | Sentinel | No valid data |
| **32758-32778** | 0x8000 ± 10 | Sentinel Range | No valid data |

### TrayWeight (DBW574)

| Value | Hex | Meaning |
|-------|-----|---------|
| **0** | 0x00 | No weight data |
| **1-30000** | 0x01-0x7530 | Weight in kg (or divide by 100) |
| **32768** | 0x8000 | Sentinel - no data |

### TrayHeight (DBW572)

| Value | Hex | Meaning | Actual Height |
|-------|-----|---------|---------------|
| **0** | 0x00 | No height data | 0 mm |
| **1** | 0x01 | Raw value | 25 mm |
| **5** | 0x05 | Raw value | 125 mm |
| **10** | 0x0A | Raw value | 250 mm |
| **32768** | 0x8000 | Sentinel | No data |

**Formula:** `actualHeight = rawValue × 25`

---

## 🎯 Decision Tree

### When You Get a Response:

```
Response from DBD4?
│
├─ 131072 (0x00020000)
│  └─ ✅ SUCCESS → Read data from Step 4
│
├─ 131073 (0x00020001)
│  └─ ❌ HI INVALID → Set HostID (Step 0)
│
├─ 196600 (0x0002FFF8)
│  └─ ❌ CGI BLOCKED → Switch to UDP mode
│
├─ 196607 (0x0002FFFF)
│  └─ ❌ SERVICE MODE → Exit service on HMI
│
├─ 131097 (0x00020019)
│  └─ ⚠️ BUSY → Wait 200ms and retry
│
└─ 0 (0x00000000)
   └─ ⚠️ STALE → Send command (Step 2)
```

### When You Get CurrentTray Value:

```
CurrentTray value?
│
├─ 0
│  └─ ✅ No tray (clean) → Normal idle
│
├─ 1-99999
│  └─ ✅ Real tray → Get weight/height (Step 5)
│
└─ 2147483648 ± 100
   └─ ⚠️ SENTINEL → Normalize to 0 (no tray)
```

### When You Get MachineMsg Value:

```
MachineMsg value?
│
├─ 0
│  └─ ✅ No error → Status = RUNNING
│
├─ 1-65527
│  └─ ❌ Error code → Status = ERROR
│
├─ 65528 (0xFFF8)
│  └─ ❌ CGI blocked → Switch to UDP
│
├─ 65530 (0xFFFA)
│  └─ 🚨 Fire alarm → CRITICAL ERROR
│
└─ 65535 (0xFFFF)
   └─ ❌ Service mode → Status = ERROR
```

---

## 🔍 Sentinel Detection

### 32-bit Values (DBD)

```javascript
function isSentinel32(value) {
  const SENTINEL = 0x80000000; // 2147483648
  const TOLERANCE = 100;
  return Math.abs(value - SENTINEL) <= TOLERANCE;
}

// Examples:
isSentinel32(2147483648) → true  (exact)
isSentinel32(2147483656) → true  (within tolerance)
isSentinel32(2147483748) → true  (within tolerance)
isSentinel32(125)        → false (real tray)
isSentinel32(0)          → false (clean zero)
```

### 16-bit Values (DBW)

```javascript
function isSentinel16(value) {
  const SENTINEL = 0x8000; // 32768
  const TOLERANCE = 10;
  return Math.abs(value - SENTINEL) <= TOLERANCE;
}

// Examples:
isSentinel16(32768) → true  (exact)
isSentinel16(32769) → true  (within tolerance)
isSentinel16(32778) → true  (within tolerance)
isSentinel16(1)     → false (real value)
isSentinel16(0)     → false (clean zero)
```

---

## 📋 Common Response Patterns

### Pattern 1: Idle Machine (No Tray)

**Clean Response:**
```
DBD4 = 131072 ✅
DBW114 = 0 ✅
DBD542 = 0 ✅
DBD106 = 0 ✅
DBW120 = 0 ✅
→ Status: RUNNING, No tray
```

**Sentinel Response:**
```
DBD4 = 131072 ✅
DBW114 = 0 ✅
DBD542 = 2147483656 ⚠️ → Normalize to 0
DBD106 = 0 ✅
DBW120 = 32769 ⚠️ → Normalize to 0
→ Status: RUNNING, No tray (sentinels normalized)
```

### Pattern 2: Tray Present

```
DBD4 = 131072 ✅
DBW114 = 0 ✅
DBD542 = 125 ✅
DBD106 = 0 ✅
DBW120 = 1 ✅
DBW574 = 15 ✅ (15 kg)
DBW572 = 5 ✅ (125 mm)
→ Status: RUNNING, Tray #125, 15kg, 125mm
```

### Pattern 3: Machine Error

```
DBD4 = 131072 ✅
DBW114 = 0
DBD542 = 0
DBD106 = 1234 ❌
DBW120 = 0
→ Status: ERROR, Error code 1234
```

### Pattern 4: Service Mode

```
DBD4 = 196607 ❌ (0x0002FFFF)
→ Status: ERROR, Service mode active
```

### Pattern 5: HostID Not Set

```
DBD4 = 131073 ❌ (0x00020001)
→ Status: ERROR, HI invalid - Set HostID first!
```

### Pattern 6: CGI Blocked

```
DBD4 = 196600 ❌ (0x0002FFF8)
→ Status: ERROR, CGI blocked - Switch to UDP
```

---

## 🎨 Color Coding for Logs

### Status Colors:
- 🟢 **GREEN** (✅) = Success, Running, Normal
- 🟡 **YELLOW** (⚠️) = Warning, Busy, Sentinel
- 🔴 **RED** (❌) = Error, Blocked, Failed
- 🔥 **FIRE** (🚨) = Critical, Emergency

### Value Interpretation:
- **0** = Usually normal (no tray, no error)
- **1-99999** = Real data (tray numbers, weights, etc.)
- **32768 ± 10** = 16-bit sentinel (normalize to 0)
- **2147483648 ± 100** = 32-bit sentinel (normalize to 0)
- **65528-65535** = Special error codes (CGI blocked, service mode, etc.)

---

## 🔧 Troubleshooting Quick Guide

| Problem | Response | Solution |
|---------|----------|----------|
| Always get 0 | DBD4 = 0 | Send command first (Step 2) |
| HI Invalid | DBD4 = 131073 | Set HostID (Step 0) |
| CGI Blocked | DBD4 = 196600 | Change Parameter 400.1 to OFF |
| Service Mode | DBD4 = 196607 | Exit service mode on HMI |
| Fake tray numbers | DBD542 = 2147483656 | Normalize sentinels to 0 |
| Timeout | No response | Check network, IP, power |
| All zeros | All values = 0 | Command not sent or stale |

---

**Use this as a quick reference when debugging responses!** 🚀
