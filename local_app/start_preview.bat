@echo off
title Persuratan Digital FITK - Local Preview Server
cd /d "%~dp0"
set PY_ANTIGRAVITY=C:\Users\sditm\AppData\Local\antigravity\python\cf9fdb85d9b77ebb\python.exe
if exist "%PY_ANTIGRAVITY%" (
  "%PY_ANTIGRAVITY%" server.py
) else (
  python server.py
)
pause
