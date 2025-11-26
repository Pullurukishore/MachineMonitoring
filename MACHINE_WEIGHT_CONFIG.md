# Machine Weight Configuration Guide

## Overview
This document explains how to maintain machine-specific max weight limits in a centralized location for use across the entire application.

---

## Centralized Configuration

### File: `backend/config/machineConfig.js`

This is the **single source of truth** for all machine-specific weight limits.

```javascript
const MACHINE_WEIGHT_LIMITS = {
  'AFM Shuttle XP 007': 500,      // 500 kg per tray
  'Store Shuttle XP 004': 490,    // 490 kg per tray
  'Store Shuttle XP 005': 490,    // 490 kg per tray
  'Store Shuttle XP 006': 490,    // 490 kg per tray
  'TRD Shuttle XP 001': 490,      // 490 kg per tray
};
```

### Default Weight
- **490 kg** - Used for any machine not explicitly configured

---

## How to Add/Update Machine Weight Limits

### Step 1: Edit Configuration File
Open `backend/config/machineConfig.js` and update the `MACHINE_WEIGHT_LIMITS` object:

```javascript
const MACHINE_WEIGHT_LIMITS = {
  'AFM Shuttle XP 007': 500,
  'Store Shuttle XP 004': 490,
  'Store Shuttle XP 005': 490,
  'Store Shuttle XP 006': 490,
  'TRD Shuttle XP 001': 490,
  'New Machine Name': 550,  // ← Add new machine here
};
```

### Step 2: Restart the Server
```bash
# Stop the service
npm stop

# Start the service
npm start
```

That's it! The change will automatically apply to:
- Main dashboard load capacity display
- Tray details modal calculations
- All API endpoints

---

## Where This Configuration is Used

### 1. Main Dashboard (`/api/status`)
**File:** `backend/routes/status.js`

```javascript
const { getMaxWeightPerTray } = require('../config/machineConfig');

async function calculateLoadCapacity(machine, trayData = []) {
  const MAX_WEIGHT_PER_TRAY = getMaxWeightPerTray(machine.machine_id);
  // ... calculations
}
```

**Displays:**
- Total Load Capacity
- Occupied Load Capacity
- Available Load Capacity
- Load Utilization Percentage

---

### 2. Tray Details Modal (`/api/tray/:machineId`)
**File:** `backend/server.js`

```javascript
const { getMaxWeightPerTray } = require('./config/machineConfig');

app.get('/api/tray/:machineId', async (req, res) => {
  const maxWeightPerTray = getMaxWeightPerTray(machineId);
  // Returns max_weight_per_tray in API response
});
```

**Frontend:** `backend/public/dashboard.html`
```javascript
const MAX_WEIGHT_PER_TRAY = data.max_weight_per_tray || 490;
// Uses value from API response
```

**Displays:**
- Per-tray utilization bars
- Individual tray capacity (e.g., "490 kg max")
- Available capacity per tray
- Summary capacity overview

---

## Benefits of Centralized Configuration

### ✅ Single Source of Truth
- Update weight limit in **one place**
- Automatically applies to **all features**
- No risk of inconsistent values

### ✅ Easy Maintenance
- Clear location for configuration
- Simple to add new machines
- No need to search through code

### ✅ Consistency
- Main dashboard and tray modal show **same values**
- API responses include correct machine-specific limits
- Calculations always use correct weights

### ✅ Type Safety
- Helper function `getMaxWeightPerTray(machineId)` provides consistent interface
- Default fallback prevents undefined values
- Easy to extend with validation if needed

---

## API Response Structure

### `/api/status` Response
```json
{
  "machines": [
    {
      "machine_id": "AFM Shuttle XP 007",
      "total_load_capacity": 5000,
      "occupied_load_capacity": 2341,
      "available_load_capacity": 2659,
      "load_utilization_percentage": 47,
      "max_weight_per_tray": 500,  // ← From config
      "total_trays": 10
    }
  ]
}
```

### `/api/tray/:machineId` Response
```json
{
  "success": true,
  "machineId": "AFM Shuttle XP 007",
  "trayData": [...],
  "count": 10,
  "max_weight_per_tray": 500  // ← From config
}
```

---

## Example: Adding a New Machine

**Scenario:** You're adding a new machine "Store Shuttle XP 008" with 600 kg max weight per tray.

### Step 1: Update Config
Edit `backend/config/machineConfig.js`:
```javascript
const MACHINE_WEIGHT_LIMITS = {
  'AFM Shuttle XP 007': 500,
  'Store Shuttle XP 004': 490,
  'Store Shuttle XP 005': 490,
  'Store Shuttle XP 006': 490,
  'TRD Shuttle XP 001': 490,
  'Store Shuttle XP 008': 600,  // ← New machine
};
```

### Step 2: Add Machine to Poller
Edit `backend/polling/poller.js`:
```javascript
const c3000Machines = [
  { id: 'Store Shuttle XP 004', ip: '192.168.82.77', serialNo: '10009193/001' },
  { id: 'Store Shuttle XP 005', ip: '192.168.82.79', serialNo: '10009175/001' },
  { id: 'Store Shuttle XP 006', ip: '192.168.82.81', serialNo: '10009183/001' },
  { id: 'TRD Shuttle XP 001', ip: '192.168.82.85', serialNo: '11004677/001' },
  { id: 'AFM Shuttle XP 007', ip: '192.168.82.83', serialNo: '11004678/001' },
  { id: 'Store Shuttle XP 008', ip: '192.168.82.90', serialNo: '12345678/001' }  // ← New
];
```

### Step 3: Restart
```bash
npm restart
```

**Result:**
- Dashboard shows correct 600 kg capacity for new machine
- Tray modal uses 600 kg for calculations
- All load capacity metrics automatically correct

---

## Troubleshooting

### Problem: Machine showing wrong weight limit

**Check:**
1. Is machine ID spelled exactly the same in config?
   - ✅ `'Store Shuttle XP 004'`
   - ❌ `'Store Shuttle XP 04'` (missing zero)
   - ❌ `'store shuttle xp 004'` (case sensitive)

2. Did you restart the server after config change?
   ```bash
   npm restart
   ```

3. Check browser console for API response:
   ```javascript
   // Should show correct max_weight_per_tray
   console.log(data.max_weight_per_tray);
   ```

### Problem: Default 490 kg being used instead of custom value

**Cause:** Machine ID not found in `MACHINE_WEIGHT_LIMITS` object.

**Solution:** Add the machine ID to config with exact spelling:
```javascript
const MACHINE_WEIGHT_LIMITS = {
  'Your Machine ID Here': 500,  // ← Must match exactly
};
```

---

## Migration Notes

### Before (Duplicated Config)
- ❌ Weight limits defined in `routes/status.js`
- ❌ Weight limits defined in `server.js`
- ❌ Hardcoded 490 in `dashboard.html`
- ❌ Risk of inconsistency

### After (Centralized Config)
- ✅ Single definition in `config/machineConfig.js`
- ✅ Imported by `routes/status.js` and `server.js`
- ✅ Dashboard uses API response value
- ✅ Guaranteed consistency

---

## Future Enhancements

### Option 1: Database Configuration
Move weight limits to database table for runtime updates without restart:
```sql
CREATE TABLE machine_config (
  machine_id VARCHAR(255) PRIMARY KEY,
  max_weight_per_tray INTEGER NOT NULL DEFAULT 490
);
```

### Option 2: Admin UI
Create admin interface to update weight limits through dashboard.

### Option 3: Validation
Add weight limit validation to prevent invalid values:
```javascript
function getMaxWeightPerTray(machineId) {
  const weight = MACHINE_WEIGHT_LIMITS[machineId] || DEFAULT_MAX_WEIGHT_PER_TRAY;
  if (weight < 100 || weight > 1000) {
    throw new Error(`Invalid weight limit: ${weight} kg`);
  }
  return weight;
}
```

---

## Summary

**To maintain max weight for both main page and tray details modal:**

1. ✅ **Edit one file:** `backend/config/machineConfig.js`
2. ✅ **Restart server:** Changes apply everywhere
3. ✅ **Automatic consistency:** Both views use same value

**No need to update:**
- ❌ `routes/status.js` (imports from config)
- ❌ `server.js` (imports from config)
- ❌ `dashboard.html` (uses API response)

**Single source of truth = Easy maintenance!**
