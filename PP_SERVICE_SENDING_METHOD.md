# How PP Service Sends Requests to C3000

## ✅ IMPORTANT: You're Already Using HostID 8001!

**Good news!** Your implementation already uses **HostID 8001** (same as PP service). You try it first, then fallback to 0, 1, 2 if needed. This is actually **BETTER** than PP's fixed approach!

```javascript
// From C3000HTTPClient.js line 471:
const hostIdsToTry = [8001, 0, 1, 2];  // ✅ 8001 first!
```

---

## 📸 Analysis of Your Screenshots

Based on the two screenshots you provided, the **PP (Brother's) service** uses a **slightly different method** than your current implementation.

---

## 🔍 What the Screenshots Show

### Screenshot 1 (16:47:49):
```
CGI C3000 192.168.1.100 (1) DC_GetDoorStatus -------->>>>>>>>>>
0x02:GetDoorStatus: EXECUTE Door=1 LvlLow=<0> LvlHi=<0>
Done (50)
REQUEST DC_GetDoorStatus
Finished: Door=1 Busy=0 CurCar=12 InOpen=1 OpeningMsg=0 Btn1=24 Btn2=0 CarLow=12 CarHi=12 CarLift=0 Ret=20000
```

### Screenshot 2 (13:16:54):
```
CGI C3000 192.168.1.100 (1) DC_GetDoorStatus -------->>>>>>>>>>
0x02:GetDoorStatus: EXECUTE Door=1 LvlLow=<0> LvlHi=<0>
Done (36)
REQUEST DC_GetDoorStatus
Finished: Door=1 Busy=1 CurCar=0 OpeningMsg=0 Btn1=0 Btn2=2 CarLow=0 CarHi=0 CarLift=0 Ret=20000
```

---

## 🎯 Key Observations

### 1. **Uses Factory-Defined List: `DC_GetDoorStatus`**
- The PP service uses the **pre-existing list** `DC_GetDoorStatus` that comes with the C3000 firmware
- **No need to create list** with `OrderValues.exe`
- This is faster and requires less setup

### 2. **Batch Write with `setValues.exe`**
From your `new.txt` file, the PP service uses:
```
http://192.168.82.79/cgi-bin/setValues.exe?PDP,,DB904.DBW100,x=8001&PDP,,DB904.DBD122,x=0&PDP,,DB904.DBD522,x=0&PDP,,DB904.DBW2,x=2
```

**What this does:**
- Sets **HostID** (DBW100) = 0x8001 (32769 in decimal)
- Sets **DBD122** = 0 (LevelLower parameter)
- Sets **DBD522** = 0 (LevelUpper parameter)
- Sends **GetDoorStatus command** (DBW2) = 0x0002

**All in ONE request!** ⚡

### 3. **Uses Hexadecimal Format (`x=`)**
- Values are in hex: `x=8001`, `x=2`, `x=0`
- Response also in hex: `x=80000000`, `x=20000`

### 4. **Reads with Pre-Existing List**
```
http://192.168.82.79/cgi-bin/ReadFile.exe?DC_GetDoorStatus
```

Response includes:
```
PDP,,DB904.DBW2,x=0
PDP,,DB904.DBW100,x=8001
PDP,,DB904.DBW114,x=8000
PDP,,DB904.DBD116,x=80000000
PDP,,DB904.DBW120,x=8000
PDP,,DB904.DBD102,x=80000000  (OpeningMsg - no error)
PDP,,DB904.DBD542,x=80000000  (Current tray)
PDP,,DB904.DBD4,x=20000       (Success response!)
```

---

## 📊 Comparison: Your Method vs PP Service

### ✅ What's THE SAME (You're Already Doing This!):
| Feature | Both Methods |
|---------|--------------|
| **HostID** | **8001** ✅ (You try 8001 first!) |
| **Command** | **GetDoorStatus (0x0002)** ✅ |
| **Protocol** | **CGI/HTTP** ✅ |
| **DB Addresses** | **DB904.DBW2, DBW100, DBD542, etc.** ✅ |
| **PLC Interface** | **C3000 CGI v1.24** ✅ |

### ❌ What's DIFFERENT:
| Feature | Your Current Method | PP Service Method |
|---------|---------------------|-------------------|
| **Write Command** | `writeVal.exe` (separate) | `setValues.exe` (batch) |
| **Number Format** | `u` (decimal) | `x` (hexadecimal) |
| **HostID Fallback** | 8001 → 0 → 1 → 2 (smart!) | 8001 only (fixed) |
| **List Name** | Custom "DoorStatus" | Factory "DC_GetDoorStatus" |
| **List Creation** | Manual with OrderValues | Pre-existing (no setup) |
| **Write Operations** | 2 requests (HostID + Command) | 1 request (batch) |
| **Response Format** | Decimal (0, 5, 12500) | Hex (8001, 80000000) |
| **Speed** | 3 requests total | 2 requests total |

---

## 🔧 How PP Service Works (Step by Step)

### Step 1: Batch Write (1 Request)
```http
GET http://192.168.1.100/cgi-bin/setValues.exe?PDP,,DB904.DBW100,x=8001&PDP,,DB904.DBD122,x=0&PDP,,DB904.DBD522,x=0&PDP,,DB904.DBW2,x=2
```

**What happens:**
1. Sets HostID = 0x8001
2. Sets LevelLower = 0
3. Sets LevelUpper = 0
4. Sends GetDoorStatus command (0x0002)

**Response:** `done`

### Step 2: Read Response (1 Request)
```http
GET http://192.168.1.100/cgi-bin/ReadFile.exe?DC_GetDoorStatus
```

**Response:**
```
PDP,,DB904.DBW2,x=0           (Command cleared by PLC)
PDP,,DB904.DBW100,x=8001      (HostID)
PDP,,DB904.DBW114,x=8000      (MachineBusy - MSB set = valid)
PDP,,DB904.DBD102,x=80000000  (OpeningMsg - sentinel = no error)
PDP,,DB904.DBD542,x=80000000  (Current tray - sentinel = no tray)
PDP,,DB904.DBD4,x=20000       (Response code = SUCCESS!)
```

**Total: 2 requests** (vs your 3 requests)

---

## 🎯 Key Differences Explained

### ✅ What's THE SAME:
1. **HostID = 8001** - You're already using the same HostID! 🎉
2. **GetDoorStatus command (0x0002)** - Same command
3. **Same DB904 addresses** - Reading same PLC data blocks
4. **Both use CGI/HTTP** - Same protocol

### ❌ What's DIFFERENT:

### 1. `setValues.exe` vs `writeVal.exe`

**Your method (writeVal.exe):**
```http
GET http://192.168.82.77/cgi-bin/writeVal.exe?PDP,,DB904.DBW100,u+0
GET http://192.168.82.77/cgi-bin/writeVal.exe?PDP,,DB904.DBW2,u+2
```
- 2 separate requests
- Writes ONE value at a time

**PP method (setValues.exe):**
```http
GET http://192.168.82.79/cgi-bin/setValues.exe?PDP,,DB904.DBW100,x=8001&PDP,,DB904.DBW2,x=2
```
- 1 request
- Writes MULTIPLE values at once
- **Atomic operation** (all or nothing)

### 2. HostID: 8001 (Same!)

**Your method:**
- HostID = **8001** (decimal) - **SAME AS PP!** ✅
- Tries 8001 first, then 0, 1, 2 as fallbacks
- Smart fallback strategy

**PP method:**
- HostID = 0x8001 (hex) = **8001** (decimal) - **SAME!** ✅
- Fixed value, no fallbacks
- Specific to machine configuration

### 3. List: Custom vs Factory

**Your method:**
- Creates custom list "DoorStatus" with `OrderValues.exe`
- Only includes 9 fields you need
- Focused, clean data

**PP method:**
- Uses factory list "DC_GetDoorStatus"
- Pre-defined by Kardex
- Includes more fields (12+)
- No setup required

---

## 📖 Understanding the Response

### Hex Response Codes:

```
DBD4,x=20000
```
- **0x00020000** = Success!
- Upper 16 bits: 0x0002 (GetDoorStatus command)
- Lower 16 bits: 0x0000 (no error)

```
DBD102,x=80000000
```
- **0x80000000** = Sentinel value
- MSB = 1 (valid data)
- Value = 0 (no error)

```
DBD542,x=80000000
```
- **0x80000000** = Sentinel value
- MSB = 1 (valid data)
- Value = 0 (no tray present)

```
DBW114,x=8000
```
- **0x8000** = Sentinel value (16-bit)
- MSB = 1 (valid data)
- Value = 0 (machine idle)

---

## 🔄 Converting Between Methods

### To Convert PP Method to Your Format:

**Hex to Decimal:**
```javascript
// PP response: x=8001
const hexValue = 0x8001;
const decimalValue = 32769;

// PP response: x=80000000
const sentinelHex = 0x80000000;
const sentinelDec = 2147483648;

// Your normalization:
if (sentinelDec >= 2147483648) {
  return 0; // Normalize to 0
}
```

**Batch Write to Individual Writes:**
```javascript
// PP method (1 request):
setValues.exe?PDP,,DB904.DBW100,x=8001&PDP,,DB904.DBW2,x=2

// Your method (2 requests):
writeVal.exe?PDP,,DB904.DBW100,u+32769
writeVal.exe?PDP,,DB904.DBW2,u+2
```

---

## ✅ Which Method is Better?

### For Speed: **PP Method Wins** ⚡
- 2 requests vs 3 requests
- Batch writes are atomic
- Uses factory list (no setup)

### For Clarity: **Your Method Wins** 📊
- Decimal format easier to read
- Focused data (9 fields vs 12+)
- Better for dashboard display
- Easier to debug

### For Compatibility: **Both Work!** ✅
- Both use documented CGI commands
- Both follow C3000 specification
- Both are officially supported

---

## 🎯 Recommendations

### Keep Your Current Method If:
1. ✅ Your dashboard works well
2. ✅ You prefer decimal format
3. ✅ You want focused data
4. ✅ Debugging is easier

### Switch to PP Method If:
1. ✅ You need maximum speed
2. ✅ You want atomic operations
3. ✅ You prefer hex format
4. ✅ You want factory lists

### Hybrid Approach (Best of Both):
```javascript
// Use setValues.exe for batch writes (PP method)
const batchWrite = async () => {
  const url = `${baseUrl}/cgi-bin/setValues.exe?` +
    `PDP,,DB904.DBW100,u=0&` +     // HostID in decimal
    `PDP,,DB904.DBW2,u=2`;          // Command in decimal
  return await fetch(url);
};

// Use your custom list for focused reads
const readStatus = async () => {
  const url = `${baseUrl}/cgi-bin/ReadFile.exe?DoorStatus`;
  return await fetch(url);
};
```

**Benefits:**
- ⚡ Fast batch writes (1 request)
- 📊 Clean decimal format
- 🎯 Focused data (9 fields)
- ✅ Best of both worlds!

---

## 📝 Implementation Example

### Option 1: Use PP Method Exactly
```javascript
async getStatusPPMethod() {
  // Step 1: Batch write (PP method)
  const writeUrl = `${this.baseUrl}/cgi-bin/setValues.exe?` +
    `PDP,,DB904.DBW100,x=8001&` +
    `PDP,,DB904.DBD122,x=0&` +
    `PDP,,DB904.DBD522,x=0&` +
    `PDP,,DB904.DBW2,x=2`;
  
  await fetch(writeUrl);
  
  // Step 2: Read with factory list
  const readUrl = `${this.baseUrl}/cgi-bin/ReadFile.exe?DC_GetDoorStatus`;
  const response = await fetch(readUrl);
  const data = await response.text();
  
  // Parse hex values
  return this.parseHexResponse(data);
}
```

### Option 2: Hybrid (Recommended)
```javascript
async getStatusHybrid() {
  // Step 1: Batch write in decimal (faster than 2 requests)
  const writeUrl = `${this.baseUrl}/cgi-bin/setValues.exe?` +
    `PDP,,DB904.DBW100,u=0&` +     // Decimal format
    `PDP,,DB904.DBW2,u=2`;          // Decimal format
  
  await fetch(writeUrl);
  
  // Step 2: Read with your custom list (focused data)
  const readUrl = `${this.baseUrl}/cgi-bin/ReadFile.exe?DoorStatus`;
  const response = await fetch(readUrl);
  const data = await response.text();
  
  // Parse decimal values (your existing code)
  return this.parseReadFileResponse(data);
}
```

---

## 🎉 Summary

### PP Service Method:
1. **Batch write** with `setValues.exe` (1 request)
2. **Hex format** (`x=8001`)
3. **Factory list** `DC_GetDoorStatus`
4. **HostID 8001** (0x8001)
5. **2 total requests**

### Your Current Method:
1. **Individual writes** with `writeVal.exe` (2 requests)
2. **Decimal format** (`u=0`)
3. **Custom list** `DoorStatus`
4. **HostID 8001** (tries 8001, 0, 1, 2) ✅ **SAME AS PP!**
5. **3 total requests**

### Both Are Valid! ✅
- PP method is **faster** (2 vs 3 requests)
- Your method is **cleaner** (decimal, focused data)
- Choose based on your needs!

---

## 🔧 Quick Fix for Your Code

If you want to match PP service exactly:

```javascript
// In C3000HTTPClient.js, add this method:
async getStatusPPStyle() {
  try {
    // Step 1: Batch write (PP method)
    const writeUrl = `${this.baseUrl}/cgi-bin/setValues.exe?` +
      `PDP,,DB904.DBW100,x=8001&` +
      `PDP,,DB904.DBD122,x=0&` +
      `PDP,,DB904.DBD522,x=0&` +
      `PDP,,DB904.DBW2,x=2`;
    
    logger.info(`C3000 ${this.ip} - Sending PP-style batch write`);
    await fetch(writeUrl);
    
    // Wait for PLC to process
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Step 2: Read with factory list
    const readUrl = `${this.baseUrl}/cgi-bin/ReadFile.exe?DC_GetDoorStatus`;
    const response = await fetch(readUrl);
    const data = await response.text();
    
    logger.info(`C3000 ${this.ip} - PP-style response: ${data}`);
    
    // Parse and return
    return this.parsePPResponse(data);
    
  } catch (error) {
    logger.error(`C3000 ${this.ip} - PP-style request failed: ${error.message}`);
    return null;
  }
}

parsePPResponse(response) {
  // Parse hex format: PDP,,DB904.DBW114,x=8000
  const values = {};
  const lines = response.split('\n');
  
  for (const line of lines) {
    if (line.includes('=')) {
      const match = line.match(/DB904\.(\w+),x=([0-9a-fA-F]+)/);
      if (match) {
        const address = match[1];
        const hexValue = parseInt(match[2], 16);
        values[address] = hexValue;
      }
    }
  }
  
  return values;
}
```

---

## 📚 References

1. **C3000 CGI Interface v1.24** - Pages 14-18 (setValues.exe, OrderValues.exe)
2. **Your Postman Checklist** - Current implementation
3. **new.txt** - PP service example
4. **COMPARISON_YOUR_VS_BROTHER.md** - Detailed comparison

---

**Created:** 2025-11-06  
**Based on:** Screenshots analysis + new.txt + C3000 documentation
