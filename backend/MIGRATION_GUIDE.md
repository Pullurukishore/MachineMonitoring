# Machine Lifecycle Management - Migration Guide

## Problem Solved
When polling new machines, old machines from previous configurations were still appearing in the API responses. This happened because the database retained all historical machine records.

## Solution Implemented
Added an `is_active` flag to track which machines are currently configured and should be displayed.

## Changes Made

### 1. Database Schema (`db/database.js`)
- Added `is_active` column to `machine_status` table (default: `true`)
- New machines are automatically marked as `is_active = true`
- Added lifecycle management functions:
  - `getActiveMachineIds()` - Get all active machine IDs
  - `markMachinesInactive(machineIds)` - Mark machines as inactive
  - `markMachinesActive(machineIds)` - Mark machines as active
- Updated `getAllMachineStatuses(includeInactive)` to filter by active status

### 2. Polling Service (`polling/poller.js`)
- Added automatic lifecycle sync on initialization
- Calls `syncMachineLifecycle()` to mark old machines as inactive
- Only currently configured machines remain active

### 3. API Routes (`routes/status.js`)
- Updated all endpoints to return only active machines
- Changed from time-based filtering to `is_active` flag filtering

### 4. Machine Manager (`manager/MachineManager.js`)
- Added `serialNumber` parameter support
- Stores and returns serial numbers with machine data

## How to Apply Changes

### Step 1: Restart the Backend Service
The database schema will auto-update when the service starts:

```bash
cd "c:\Machine monitoring\backend"
npm start
```

### Step 2: Verify Active Machines
After restart, the system will:
1. Mark the 6 newly configured machines as active:
   - Store Shuttle XP 004 (10009193/001)
   - Store Shuttle XP 005 (10009175/001)
   - Store Shuttle XP 006 (10009183/001)
   - Store Shuttle XP 002 (06006940/001)
   - AFM Shuttle XP 007 (11004678/001)
   - TRD Shuttle XP 001 (11004677/001)

2. Automatically mark any old machines as inactive

### Step 3: Clean Old Data (Optional)
If you want to permanently delete old inactive machines from the database:

```sql
-- Connect to PostgreSQL
psql -U postgres -d machine_monitoring

-- View inactive machines
SELECT machine_id, is_active, last_updated FROM machine_status WHERE is_active = false;

-- Delete inactive machines (if desired)
DELETE FROM machine_status WHERE is_active = false;
```

## API Behavior

### Before Fix
- API returned all machines updated in the last 2 minutes
- Old machines could still appear if recently updated

### After Fix
- API returns only machines with `is_active = true`
- Only currently configured machines appear
- Old machines automatically hidden when new configuration loads

## Testing

1. **Check Active Machines:**
   ```bash
   curl http://localhost:3001/api/status/simple
   ```
   Should show only the 6 configured machines.

2. **Check Polling Status:**
   ```bash
   curl http://localhost:3001/api/polling/status
   ```

3. **Verify in Database:**
   ```sql
   SELECT machine_id, is_active, last_updated 
   FROM machine_status 
   ORDER BY is_active DESC, last_updated DESC;
   ```

## No Breaking Changes
- Existing API endpoints work the same way
- Response format unchanged
- Only the filtering logic improved
- Old data preserved but hidden (can be restored if needed)
