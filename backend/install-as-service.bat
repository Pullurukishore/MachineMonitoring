@echo off
REM Kardex Machine Monitoring - Windows Service Installer
REM Run this as Administrator

echo.
echo ========================================
echo  Kardex Machine Monitoring
echo  Windows Service Installation
echo ========================================
echo.

REM Check for admin rights
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: This script requires Administrator privileges!
    echo.
    echo Please right-click this file and select "Run as administrator"
    echo.
    pause
    exit /b 1
)

echo [1/3] Installing node-windows dependency...
call npm install

echo.
echo [2/3] Installing Windows service...
node install-service.js

echo.
echo [3/3] Done!
echo.
echo Service Name: Kardex Machine Monitoring
echo Dashboard: http://localhost:3006
echo.
echo To manage the service:
echo   - Open Services (services.msc)
echo   - Find "Kardex Machine Monitoring"
echo.
pause
