@echo off
title SmartIA - Balanca
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-balanca.ps1" %*
pause
