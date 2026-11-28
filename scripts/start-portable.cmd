@echo off
setlocal
cd /d "%~dp0" || exit /b 1
"%~dp0runtime\node.exe" "%~dp0dist\src\index.js" %*
exit /b %errorlevel%
