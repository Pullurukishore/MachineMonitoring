# C2000 Tray Details - Complete Field Reference

## Updated Implementation ✅

Your C2000 client now parses **ALL available tray details** from the T3 protocol response.

---

## Complete Response Fields

### **Tray Information**

| Field | Type | Description | Values | Status |
|-------|------|-------------|--------|--------|
| `current_tray` | Number | Tray number in work position | 0-999 (0 = no tray) | ✅ Parsed |
| `tray_height` | Number | Height of current tray | 0-99 | ✅ **NEWLY ADDED** |
| `access_opening_active` | Boolean | Tray present in opening | true/false | ✅ Parsed |

### **Access Control**

| Field | Type | Description | Values | Status |
|-------|------|-------------|--------|--------|
| `access_locked` | Boolean | Access opening locked | true/false | ✅ **NEWLY ADDED** |

### **Machine Status**

| Field | Type | Description | Values | Status |
|-------|------|-------------|--------|--------|
| `unit_running` | Boolean | Machine running | true/false | ✅ Parsed |
| `safety_device_ok` | Boolean | Safety device status | true/false | ✅ Parsed |
| `error_code` | String | Error number | '0000'-'9999' | ✅ Parsed |
| `e1_buffer_access` | Boolean | E1 buffer active | true/false | ✅ Parsed |
| `e2_buffer_access` | Boolean | E2 buffer active | true/false | ✅ Parsed |

---

## Example Response Data

### Scenario 1: Tray Present
```javascript
{
  current_tray: 125,           // Tray #125 is present
  tray_height: 15,             // Height is 15 units
  access_opening_active: true, // Tray is in opening
  access_locked: false,        // Access is active (not locked)
  unit_running: true,          // Machine is running
  safety_device_ok: true,      // No safety issues
  error_code: '0000',          // No errors
  e1_buffer_access: false,
  e2_buffer_access: false,
  protocol_used: 'T3/UDP'
}
```

### Scenario 2: No Tray
```javascript
{
  current_tray: 0,             // No tray present
  tray_height: 0,              // No height data
  access_opening_active: false,// No tray in opening
  access_locked: false,
  unit_running: false,         // Machine idle
  safety_device_ok: true,
  error_code: '0000',
  e1_buffer_access: false,
  e2_buffer_access: false,
  protocol_used: 'T3/UDP'
}
```

### Scenario 3: Error State
```javascript
{
  current_tray: 87,
  tray_height: 22,
  access_opening_active: true,
  access_locked: false,
  unit_running: false,         // Machine stopped
  safety_device_ok: false,     // ⚠️ Safety device released!
  error_code: '0042',          // ⚠️ Error code 42
  e1_buffer_access: false,
  e2_buffer_access: false,
  protocol_used: 'T3/UDP'
}
```

---

## T3 Protocol Mapping

### Response Structure (17+ bytes)
```
Position  Field      Description
--------  ---------  ----------------------------------
0-1       G10, G1    Access opening ID
2-4       T100-T1    Tray number (3 digits)
5         n          Tray in opening (0/1)
6         e          Safety device (0=OK, 1=error)
7         f          Unit running (0/1)
8         g          E1 buffer access (0/1)
9         h          E2 buffer access (0/1)
10-13     E1000-E1   Error code (4 digits)
14        Z          Access locked (0=active, 1=locked)
15-16     H10, H1    Tray height (2 digits)
```

---

## What Changed

### Before
```javascript
const fields = {
  current_tray: 0,
  error_code: '0000',
  unit_running: false,
  safety_device_ok: true,
  access_opening_active: true,
  e1_buffer_access: false,
  e2_buffer_access: false
};
```

### After (Now)
```javascript
const fields = {
  current_tray: 0,
  tray_height: 0,              // ✅ NEW
  access_locked: false,        // ✅ NEW
  error_code: '0000',
  unit_running: false,
  safety_device_ok: true,
  access_opening_active: true,
  e1_buffer_access: false,
  e2_buffer_access: false
};
```

---

## Logging Output

When a tray is detected, you'll now see:
```
C2000 192.168.82.76 - ✅ Tray detected: Tray #125 (T3: 125)
C2000 192.168.82.76 - Tray #125 height: 15
C2000 Parsed: Tray=125, Height=15, Running=true, Error=0000, Locked=false
```

---

## Usage in Your Code

Access the tray details from the status response:

```javascript
const result = await c2000Client.getStatus();

if (result.status === 'RUNNING' && result.data) {
  console.log(`Tray Number: ${result.data.current_tray}`);
  console.log(`Tray Height: ${result.data.tray_height}`);
  console.log(`Tray Present: ${result.data.access_opening_active}`);
  console.log(`Access Locked: ${result.data.access_locked}`);
}
```

---

## Summary

✅ **Tray number** - Which tray is in the access opening  
✅ **Tray height** - Loading height of the tray  
✅ **Tray presence** - Boolean flag if tray is present  
✅ **Access lock status** - Whether access opening is locked  

All tray-related fields from the T3 protocol are now parsed and available!
