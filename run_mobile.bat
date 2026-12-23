@echo off
title Urdu Braille AI - Mobile App Server
cd /d "%~dp0"
echo ========================================================
echo   Starting Urdu Braille AI Mobile App Server...
echo ========================================================
.\.venv\Scripts\python.exe mobile\server.py
pause
