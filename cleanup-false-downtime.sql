-- Cleanup Script for False Downtime Bug
-- Run this after deploying the code fix to clean up bad historical data

-- ============================================================================
-- STEP 1: Backup Current Data (IMPORTANT!)
-- ============================================================================
-- Run this in your terminal BEFORE executing cleanup:
-- pg_dump -U postgres -d kardex_monitoring > backup_before_cleanup.sql


-- ============================================================================
-- STEP 2: Inspect Current Issues
-- ============================================================================

-- Check machines with downtime but not in ERROR state
SELECT 
  machine_id,
  status,
  last_known_status,
  total_downtime_seconds,
  total_downtime_seconds / 3600.0 as downtime_hours,
  last_downtime_start,
  CASE 
    WHEN status = 'ERROR' AND last_downtime_start IS NOT NULL THEN 
      EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_downtime_start))
    ELSE 0
  END as current_downtime_seconds
FROM machine_status
WHERE (total_downtime_seconds > 0 OR last_downtime_start IS NOT NULL)
  AND status != 'ERROR'
ORDER BY total_downtime_seconds DESC;

-- Check ERROR sessions in session_history
SELECT 
  machine_id,
  COUNT(*) as error_session_count,
  SUM(duration_seconds) as total_error_seconds,
  SUM(duration_seconds) / 3600.0 as total_error_hours,
  MIN(session_start) as first_error,
  MAX(session_start) as last_error
FROM session_history
WHERE state = 'ERROR'
GROUP BY machine_id
ORDER BY total_error_seconds DESC;

-- Check specific C3000 machine
SELECT 
  id,
  machine_id,
  session_start,
  session_end,
  state,
  duration_seconds,
  duration_seconds / 60.0 as duration_minutes,
  EXTRACT(EPOCH FROM (COALESCE(session_end, CURRENT_TIMESTAMP) - session_start)) as calculated_duration
FROM session_history
WHERE machine_id LIKE 'C3000%'
  AND state = 'ERROR'
ORDER BY session_start DESC;


-- ============================================================================
-- STEP 3: Cleanup Options (Choose ONE)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- OPTION 1: Conservative - Reset only stale downtime counters
-- (Keeps session history intact, only fixes machine_status table)
-- ----------------------------------------------------------------------------
-- This clears downtime counters for machines not currently in ERROR state
UPDATE machine_status 
SET 
  total_downtime_seconds = 0,
  last_downtime_start = NULL
WHERE (total_downtime_seconds > 0 OR last_downtime_start IS NOT NULL)
  AND status != 'ERROR';

-- Verify the fix
SELECT 
  machine_id,
  status,
  total_downtime_seconds,
  last_downtime_start
FROM machine_status
WHERE machine_id LIKE 'C3000%';


-- ----------------------------------------------------------------------------
-- OPTION 2: Moderate - Delete suspicious ERROR sessions
-- (Removes ERROR sessions that are likely false positives)
-- ----------------------------------------------------------------------------
-- This is more aggressive - it removes ERROR sessions from session_history
-- Use this if you want to clean historical data too

-- First, identify suspicious sessions (review before deleting!)
SELECT 
  id,
  machine_id,
  session_start,
  session_end,
  duration_seconds,
  duration_seconds / 60.0 as duration_minutes
FROM session_history
WHERE state = 'ERROR'
  AND duration_seconds < 60  -- Very short ERROR sessions (< 1 minute) are suspicious
ORDER BY machine_id, session_start DESC;

-- If you're confident, delete them:
-- DELETE FROM session_history
-- WHERE state = 'ERROR'
--   AND duration_seconds < 60;  -- Adjust threshold as needed

-- Also reset counters
UPDATE machine_status 
SET 
  total_downtime_seconds = 0,
  last_downtime_start = NULL
WHERE status != 'ERROR';


-- ----------------------------------------------------------------------------
-- OPTION 3: Nuclear - Clear all session history and start fresh
-- (Use only if you don't need historical data)
-- ----------------------------------------------------------------------------
-- WARNING: This deletes ALL session history!
-- TRUNCATE TABLE session_history;

-- UPDATE machine_status 
-- SET 
--   total_uptime_seconds = 0,
--   total_downtime_seconds = 0,
--   last_downtime_start = NULL,
--   last_status_change = CURRENT_TIMESTAMP;


-- ============================================================================
-- STEP 4: Recalculate Downtime from Session History (Optional)
-- ============================================================================
-- If you kept session_history but want to recalculate total_downtime_seconds

-- First, reset all counters
UPDATE machine_status 
SET total_downtime_seconds = 0;

-- Then recalculate from closed ERROR sessions
UPDATE machine_status ms
SET total_downtime_seconds = COALESCE(
  (SELECT SUM(duration_seconds)
   FROM session_history sh
   WHERE sh.machine_id = ms.machine_id
     AND sh.state = 'ERROR'
     AND sh.session_end IS NOT NULL),
  0
);

-- Verify recalculation
SELECT 
  machine_id,
  total_downtime_seconds,
  total_downtime_seconds / 3600.0 as downtime_hours
FROM machine_status
WHERE total_downtime_seconds > 0
ORDER BY total_downtime_seconds DESC;


-- ============================================================================
-- STEP 5: Verification Queries
-- ============================================================================

-- Check all machines after cleanup
SELECT 
  machine_id,
  status,
  last_known_status,
  total_uptime_seconds / 3600.0 as uptime_hours,
  total_downtime_seconds / 3600.0 as downtime_hours,
  last_downtime_start,
  last_status_change
FROM machine_status
ORDER BY machine_id;

-- Check session counts
SELECT 
  machine_id,
  state,
  COUNT(*) as session_count,
  SUM(duration_seconds) / 3600.0 as total_hours
FROM session_history
WHERE state IN ('RUNNING', 'ERROR')
GROUP BY machine_id, state
ORDER BY machine_id, state;

-- Check for any remaining anomalies
SELECT 
  machine_id,
  status,
  total_downtime_seconds,
  last_downtime_start
FROM machine_status
WHERE (total_downtime_seconds > 0 OR last_downtime_start IS NOT NULL)
  AND status != 'ERROR';


-- ============================================================================
-- RECOMMENDED APPROACH
-- ============================================================================
-- 1. Run STEP 2 queries to understand the issue
-- 2. Use OPTION 1 (Conservative) to fix machine_status table
-- 3. Monitor for 24 hours
-- 4. If issues persist, consider OPTION 2 to clean session_history
-- ============================================================================
