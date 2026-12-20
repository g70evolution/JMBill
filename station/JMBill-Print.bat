@echo off
rem JMBill print station - double-click to start
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File "%~dp0JMBill-Print.ps1"
