@echo off
title SmartIA - Calibrar balanca
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0calibrar-balanca.ps1" %*
pause
