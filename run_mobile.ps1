# PowerShell Launcher for Mobile App
Set-Location -Path $PSScriptRoot
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Starting Urdu Braille AI Mobile App Server...        " -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan
& ".\.venv\Scripts\python.exe" "mobile\server.py"
