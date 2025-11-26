@echo off
echo ========================================
echo   RESTARTING WITH DOWNTIME FIXES
echo ========================================
echo.
echo This will:
echo  1. Stop the current server
echo  2. Apply downtime service-off fix
echo  3. Start the server with the fixed code
echo.
echo FIXES APPLIED:
echo  - Service downtime no longer counted as machine downtime
echo  - Machines transition to UNREACHABLE on service shutdown
echo  - Proper downtime finalization on shutdown
echo.
echo Press Ctrl+C now if you want to cancel
timeout /t 5
echo.
echo Starting server with fixes...
npm start
