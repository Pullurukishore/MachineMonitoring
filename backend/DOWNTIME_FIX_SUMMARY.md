# Downtime Calculation Fix - Complete Summary

## Issue Reported

**Problem:** Machines showing incorrect downtime values when monitoring service is stopped/restarted.

**Example from User:**
```
Store Shuttle XP 002    - 0h 0m 0s current / 18h 11m 31s total
AFM Shuttle XP 007      - 0h 0m 0s current / 18h 11m 31s total
Store Shuttle XP 004    - 0h 0m 0s current / 18h 11m 31s total
```

**User's Observation:**
> "downtime is not fixed when service is off during unreaching also it is calculating like error"

## Root Cause Analysis

### The Problem

When the monitoring service was stopped (either gracefully with Ctrl+C or ungracefully via crash):

1. **Machines remained in their last status** (ERROR, RUNNING, etc.)
2. **`last_downtime_start` timestamp was cleared** on graceful shutdown
3. **BUT: Status was NOT updated to UNREACHABLE**
4. **Result:** Machines in ERROR state appeared to continue accumulating downtime

### Why This Happened

The original `closeAllOpenSessions()` function:
- ✅ Closed open sessions in `session_history`
- ✅ Finalized and cleared `last_downtime_start`
- ❌ Did NOT change machine status to UNREACHABLE
- ❌ Service downtime was ambiguous (looked like machine downtime)

### The Core Issue

**Service Downtime ≠ Machine Downtime**

- **UNREACHABLE** = Monitoring service issue (network down, service off)
  - We don't know the actual machine state
  - Should NOT count as machine downtime
  
- **ERROR** = Machine has a fault/error
  - Machine responded but has errors
  - SHOULD count as machine downtime

When service stops, we cannot monitor machines → They should be UNREACHABLE, not ERROR.

## The Fix

### What Was Changed

**File:** `backend/db/database.js`  
**Function:** `closeAllOpenSessions()` (lines 919-983)

### Key Changes

1. **Finalize Downtime** - Accumulate ERROR time up to shutdown moment
2. **Clear Tracking** - Set `last_downtime_start = NULL`
3. **⭐ NEW: Transition to UNREACHABLE** - Mark all machines as unreachable
4. **⭐ NEW: Preserve Last Status** - Remember if machine was RUNNING or ERROR
5. **Update Timestamps** - Proper last_status_change and last_updated

### SQL Logic

```sql
UPDATE machine_status
SET 
  -- Step 1: Finalize any ongoing downtime
  total_downtime_seconds = CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      total_downtime_seconds + GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start)))
    ELSE total_downtime_seconds
  END,
  
  -- Step 2: Clear downtime tracking
  last_downtime_start = NULL,
  
  -- Step 3: Transition to UNREACHABLE (service is stopping)
  status = 'UNREACHABLE',
  
  -- Step 4: Save the last known operational status
  last_known_status = CASE 
    WHEN status IN ('RUNNING', 'ERROR') THEN status
    ELSE COALESCE(last_known_status, 'UNKNOWN')
  END,
  
  -- Step 5: Update timestamps
  last_status_change = CURRENT_TIMESTAMP,
  last_updated = CURRENT_TIMESTAMP
  
WHERE is_active = true
```

## How It Works Now

### Timeline Example: Machine in ERROR State

```
10:00 AM - Machine enters ERROR
           status = 'ERROR'
           last_downtime_start = 10:00 AM
           Current downtime: 0 minutes
           Total downtime: 0 minutes

10:30 AM - Service stops (Ctrl+C)
           ✅ Finalize: total_downtime_seconds += 1800 (30 minutes)
           ✅ Clear: last_downtime_start = NULL
           ✅ Transition: status = 'UNREACHABLE'
           ✅ Preserve: last_known_status = 'ERROR'
           Current downtime: 0 minutes
           Total downtime: 30 minutes

10:31 AM - 6:00 PM (Service is OFF - 7.5 hours)
           status = 'UNREACHABLE'
           last_downtime_start = NULL
           Current downtime: 0 minutes ✅ (NOT accumulating!)
           Total downtime: 30 minutes ✅ (NOT increasing!)

6:00 PM  - Service restarts
           status = 'UNREACHABLE' (until first poll)
           Current downtime: 0 minutes ✅
           Total downtime: 30 minutes ✅

6:01 PM  - First poll after restart
           
           IF machine is still in ERROR:
             status = 'ERROR'
             last_downtime_start = 6:01 PM (NEW session)
             Current downtime: 0 minutes (fresh start)
             Total downtime: 30 minutes (from before)
           
           IF machine recovered:
             status = 'RUNNING'
             last_downtime_start = NULL
             Current downtime: 0 minutes
             Total downtime: 30 minutes (from before)
```

### Key Points

✅ **Service downtime (7.5 hours) NOT counted as machine downtime**  
✅ **Only actual machine ERROR time (30 minutes) is counted**  
✅ **Clear distinction: UNREACHABLE = service issue, ERROR = machine issue**  
✅ **Downtime resumes only if machine is still in ERROR after restart**

## Expected Behavior

### Dashboard Display After Service Restart

**Immediately after restart (before first poll):**
```
Machine Name          Status        Current Downtime  Total Downtime
Store Shuttle XP 002  UNREACHABLE   0h 0m 0s         0h 30m 0s
AFM Shuttle XP 007    UNREACHABLE   0h 0m 0s         0h 0m 0s
```

**After first poll (20 seconds later):**
```
Machine Name          Status        Current Downtime  Total Downtime
Store Shuttle XP 002  ERROR         0h 0m 20s        0h 30m 20s  (if still ERROR)
AFM Shuttle XP 007    RUNNING       0h 0m 0s         0h 0m 0s    (if recovered)
```

### Log Messages

**On Service Shutdown:**
```
Closed 6 open session(s) on shutdown:
  └─ Store Shuttle XP 002: ERROR session (1800s)
  └─ AFM Shuttle XP 007: RUNNING session (3600s)
  ...
Finalized downtime and transitioned 6 machine(s) to UNREACHABLE on shutdown:
  └─ Store Shuttle XP 002: Last status was ERROR
  └─ AFM Shuttle XP 007: Last status was RUNNING
  ...
```

**On Service Startup:**
```
Cleaning up stale downtime tracking...
Cleaned up stale downtime tracking for 0 machine(s) on startup
(or if crash occurred)
Cleaned up stale downtime tracking for 2 machine(s) on startup:
  └─ Store Shuttle XP 002: ERROR (stale duration: 8h 15m)
```

## Testing the Fix

### Quick Test (5 minutes)

```bash
# 1. Start service
cd "c:\Machine monitoring\backend"
npm start

# 2. Wait 30 seconds for machines to be polled

# 3. Note current downtime values on dashboard

# 4. Stop service
Ctrl+C

# 5. Verify logs show:
#    "Finalized downtime and transitioned X machine(s) to UNREACHABLE"

# 6. Wait 2-3 minutes

# 7. Restart service
npm start

# 8. Check dashboard immediately:
#    - All machines should show UNREACHABLE
#    - Current downtime should be 0h 0m 0s
#    - Total downtime should NOT have increased

# 9. Wait 20 seconds for first poll
#    - Machines update to actual status
```

### Verification Query

```sql
SELECT 
  machine_id,
  status,
  last_known_status,
  last_downtime_start,
  total_downtime_seconds / 3600.0 as total_hours,
  CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start)) / 60.0
    ELSE 0
  END as current_minutes,
  last_updated
FROM machine_status
WHERE is_active = true;
```

**Expected after restart:**
- `status` = 'UNREACHABLE'
- `last_downtime_start` = NULL
- `current_minutes` = 0

## Files Modified

1. **`backend/db/database.js`**
   - Enhanced `closeAllOpenSessions()` function

## Documentation Created

1. **`backend/docs/DOWNTIME_SERVICE_OFF_FIX.md`** - Detailed technical documentation
2. **`backend/FIXES_APPLIED_SERVICE_OFF.md`** - Quick reference guide
3. **`backend/DOWNTIME_FIX_SUMMARY.md`** - This summary (executive overview)
4. **`backend/docs/DOWNTIME_FIX.md`** - Updated with reference to new fix

## Success Criteria

| Criteria | Status |
|----------|--------|
| Service downtime NOT counted as machine downtime | ✅ FIXED |
| Machines transition to UNREACHABLE on service stop | ✅ FIXED |
| Last known status preserved | ✅ FIXED |
| Downtime tracking cleared on shutdown | ✅ FIXED |
| No false accumulation during service off | ✅ FIXED |
| Proper logs during shutdown/startup | ✅ FIXED |
| Clean state after restart | ✅ FIXED |

## Next Steps

1. **Restart the service** to apply the fix:
   ```bash
   cd "c:\Machine monitoring\backend"
   .\RESTART_WITH_FIXES.bat
   ```

2. **Monitor the logs** during shutdown and startup

3. **Verify dashboard** shows correct values after restart

4. **Test with actual downtime** - Let a machine go into ERROR, stop service, wait, restart

5. **If needed:** Use reset script to clear any accumulated incorrect values:
   ```bash
   node scripts/reset-downtime.js
   ```

## Support

If you still see incorrect downtime values:

1. **Check logs** for shutdown/startup messages
2. **Run verification query** (see above)
3. **Check service is stopping gracefully** (Ctrl+C, not force kill)
4. **Review detailed docs** in `DOWNTIME_SERVICE_OFF_FIX.md`
5. **Reset if needed** with `node scripts/reset-downtime.js`

## Related Documentation

- **`DOWNTIME_SERVICE_OFF_FIX.md`** - Full technical details
- **`DOWNTIME_FIX.md`** - Original downtime fix documentation
- **`FIXES_APPLIED_SERVICE_OFF.md`** - Quick reference
- **`DOWNTIME_FIX_SUMMARY.md`** - This document

---

**Status:** ✅ **FIXED AND READY FOR TESTING**

**Impact:** All machines with active monitoring

**Backward Compatible:** Yes, no breaking changes

**Rollback:** Not recommended (reintroduces the bug)
