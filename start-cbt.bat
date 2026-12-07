@echo off
title SmartCBT Enterprise Server
echo ========================================================
echo   Menjalankan Server SmartCBT Enterprise (Port 3000)...
echo   Buka Browser di: http://localhost:3000
echo ========================================================
start http://localhost:3000
node "%~dp0server.js"
pause
