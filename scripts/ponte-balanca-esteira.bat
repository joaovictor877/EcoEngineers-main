@echo off
title EcoEngineers - Balanca da esteira
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ponte-balanca-esteira.ps1" %*
pause
