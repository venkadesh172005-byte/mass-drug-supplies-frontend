@echo off
title Mass Drug Suppliers - Offline Desktop Launcher
cd /d "%~dp0"
echo Starting Mass Drug Suppliers Offline Server...
start "" http://localhost:4173/
call npx vite preview --host 127.0.0.1 --port 4173 --strictPort
pause
