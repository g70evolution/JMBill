@echo off
rem JMBill print station - debug: shows errors in a console window
powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -NoExit -File "%~dp0JMBill-Print.ps1"
