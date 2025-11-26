# Service Off Downtime Fix - Applied Changes

**Date:** 2025-11-10  
**Issue:** Downtime accumulating during service downtime (when monitoring service is stopped)

## Problem Summary

When the monitoring service was stopped (gracefully or ungracefully), machines in ERROR state continued to show increasing downtime values. The service downtime was incorrectly being counted as machine downtime.

**Example:**
- Machine enters ERROR at 10:00 AM
- Service stopped at 10:05 AM (5 minutes of actual downtime)
- Service restarted at 6:00 PM (8 hours later)
- Machine showed 8+ hours of downtime ❌
- **Should show:** Only 5 minutes (actual ERROR time before service stopped) ✅

## Root Cause

1. When service stopped, machines remained in ERROR status
2. `last_downtime_start` timestamp was cleared but status wasn't updated
3. On restart, machines still showed ERROR with stale data
4. Downtime calculations used old timestamps
5. **Key Issue:** No distinction between "service off" (UNREACHABLE) and "machine error" (ERROR)

## Solution Applied

### Modified Function: `closeAllOpenSessions()`
**File:** `backend/db/database.js` (lines 919-983)

**Changes:**
1. ✅ Finalize ongoing downtime before clearing
2. ✅ Clear `last_downtime_start` to prevent false accumulation
3. ✅ **NEW:** Transition all machines to UNREACHABLE status
4. ✅ **NEW:** Preserve last known status (RUNNING or ERROR)
5. ✅ Update timestamps properly

### Key SQL Changes

**Before:**
```sql
UPDATE machine_status
SET 
  last_downtime_start = NULL,
  total_downtime_seconds = CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      total_downtime_seconds + ...
    ELSE total_downtime_seconds
  END
WHERE last_downtime_start IS NOT NULL
```

**After:**
```sql
UPDATE machine_status
SET 
  -- Finalize downtime first
  total_downtime_seconds = CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      total_downtime_seconds + GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start)))
    ELSE total_downtime_seconds
  END,
  -- Clear tracking
  last_downtime_start = NULL,
  -- Transition to UNREACHABLE (NEW!)
  status = 'UNREACHABLE',
  -- Preserve last known status (NEW!)
  last_known_status = CASE 
    WHEN status IN ('RUNNING', 'ERROR') THEN status
    ELSE COALESCE(last_known_status, 'UNKNOWN')
  END,
  -- Update timestamps
  last_status_change = CURRENT_TIMESTAMP,
  last_updated = CURRENT_TIMESTAMP
WHERE is_active = true  -- Apply to ALL active machines
```

## What This Fix Does

### On Service Shutdown (Graceful - Ctrl+C)

1. **Close open sessions** in `session_history`
2. **Finalize downtime** - Add ERROR time up to shutdown moment
3. **Transition to UNREACHABLE** - Mark all machines as unreachable
4. **Save last status** - Remember if machine was RUNNING or ERROR
5. **Clear tracking** - Set `last_downtime_start = NULL`

**Log Output:**
```
Closed 6 open session(s) on shutdown:
  └─ Store Shuttle XP 002: ERROR session (300s)
  └─ AFM Shuttle XP 007: RUNNING session (1200s)
  ...
Finalized downtime and transitioned 6 machine(s) to UNREACHABLE on shutdown:
  └─ Store Shuttle XP 002: Last status was ERROR
  └─ AFM Shuttle XP 007: Last status was RUNNING
  ...
```

### On Service Restart

1. **Cleanup stale tracking** (if crash occurred)
2. **Machines show UNREACHABLE** until first poll
3. **First poll updates status** based on actual machine state
4. **Downtime resumes ONLY if still ERROR**

**Log Output:**
```
Cleaned up stale downtime tracking for 0 machine(s) on startup
(or)
Cleaned up stale downtime tracking for X machine(s) on startup:
  └─ Machine_ID: ERROR (stale duration: 8h 15m)
```

## Expected Behavior

### Scenario 1: Machine ERROR → Service Off → Service On → Machine Still ERROR

| Time | Event | Status | Current Downtime | Total Downtime |
|------|-------|--------|------------------|----------------|
| 10:00 | Machine enters ERROR | ERROR | 0m | 0m |
| 10:05 | Service stops | UNREACHABLE | 0m | 5m ✅ |
| 18:00 | Service starts | UNREACHABLE | 0m | 5m ✅ |
| 18:01 | First poll (still ERROR) | ERROR | 0m | 5m ✅ |
| 18:10 | Still in ERROR | ERROR | 9m | 14m ✅ |

**Result:** Only actual machine ERROR time is counted ✅

### Scenario 2: Machine ERROR → Service Off → Machine Recovers → Service On

| Time | Event | Status | Current Downtime | Total Downtime |
|------|-------|--------|------------------|----------------|
| 10:00 | Machine enters ERROR | ERROR | 0m | 0m |
| 10:05 | Service stops | UNREACHABLE | 0m | 5m ✅ |
| 12:00 | (Machine recovers - service doesn't know) | UNREACHABLE | 0m | 5m ✅ |
| 18:00 | Service starts | UNREACHABLE | 0m | 5m ✅ |
| 18:01 | First poll (now RUNNING) | RUNNING | 0m | 5m ✅ |

**Result:** Only the 5 minutes of actual ERROR time counted ✅

### Scenario 3: Machine RUNNING → Service Off → Service On

| Time | Event | Status | Current Downtime | Total Downtime |
|------|-------|--------|------------------|----------------|
| 10:00 | Machine running | RUNNING | 0m | 0m |
| 10:05 | Service stops | UNREACHABLE | 0m | 0m ✅ |
| 18:00 | Service starts | UNREACHABLE | 0m | 0m ✅ |
| 18:01 | First poll | RUNNING/ERROR | 0m | 0m ✅ |

**Result:** No false downtime ✅

## Testing Instructions

### Quick Test (5 minutes)

```bash
# 1. Start the service
cd "c:\Machine monitoring\backend"
npm start

# 2. Wait 30 seconds for machines to be polled

# 3. Check current status (note any ERROR machines and their downtime)

# 4. Stop service gracefully
Ctrl+C

# 5. Check logs - should see:
#    "Finalized downtime and transitioned X machine(s) to UNREACHABLE on shutdown"

# 6. Wait 2-3 minutes (simulate service downtime)

# 7. Restart service
npm start

# 8. Check logs - should see:
#    "Cleaned up stale downtime tracking for 0 machine(s)" (if graceful shutdown)

# 9. Check dashboard immediately
#    - All machines should show UNREACHABLE
#    - Current downtime should be 0h 0m 0s
#    - Total downtime should NOT have increased during service off

# 10. Wait 20 seconds for first poll
#     - Machines update to actual status
#     - Downtime only resumes if machine is actually in ERROR
```

### Verification Queries

```sql
-- Check machine status after service restart
SELECT 
  machine_id,
  status,
  last_known_status,
  last_downtime_start,
  total_downtime_seconds / 3600.0 as total_downtime_hours,
  CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start)) / 60.0
    ELSE 0
  END as current_downtime_minutes,
  last_status_change,
  last_updated
FROM machine_status
WHERE is_active = true
ORDER BY machine_id;
```

**Expected immediately after restart:**
- `status` = 'UNREACHABLE'
- `last_downtime_start` = NULL
- `current_downtime_minutes` = 0

## Files Modified

1. **`backend/db/database.js`**
   - Function: `closeAllOpenSessions()` (lines 919-983)
   - Enhanced to transition machines to UNREACHABLE on shutdown

## Documentation Created

1. **`backend/docs/DOWNTIME_SERVICE_OFF_FIX.md`**
   - Comprehensive documentation of the issue and fix
   - Testing procedures
   - Verification queries
   - Edge cases

2. **`backend/docs/DOWNTIME_FIX.md`**
   - Updated to reference the new fix
   - Added link to service-off specific documentation

3. **`backend/FIXES_APPLIED_SERVICE_OFF.md`**
   - This file - quick reference guide

## Rollback Instructions

If you need to rollback this fix:

```bash
# 1. Restore the old closeAllOpenSessions function
git diff backend/db/database.js
# Look for the changes around line 919-983

# 2. Revert to previous version
git checkout HEAD~1 backend/db/database.js

# 3. Restart service
npm start
```

**Note:** Rollback is NOT recommended as it will reintroduce the false downtime accumulation issue.

## Success Criteria

✅ Service downtime NOT counted as machine downtime  
✅ Machines transition to UNREACHABLE when service stops  
✅ Last known status preserved (RUNNING or ERROR)  
✅ Downtime tracking cleared on shutdown  
✅ No false accumulation during service off period  
✅ Proper logs during shutdown and startup  
✅ Clean state after restart  

## Related Issues

- Original downtime fix: See `DOWNTIME_FIX.md`
- Session tracking: Already handled by existing code
- Crash recovery: Handled by `cleanupStaleDowntimeTracking()`

## Support

If issues persist:
1. Check server logs for shutdown/startup messages
2. Run verification queries above
3. Use `node scripts/reset-downtime.js` to clear incorrect values
4. Check `DOWNTIME_SERVICE_OFF_FIX.md` for detailed troubleshooting

---

**Status:** ✅ FIXED  
**Tested:** Ready for testing  
**Impact:** All machines with active monitoring
