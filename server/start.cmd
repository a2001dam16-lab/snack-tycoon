@echo off
rem Start the game server and the Cloudflare tunnel, each in its own window.
cd /d "%~dp0"
if not exist node_modules call npm install
start "snack-tycoon server" cmd /k "node server.mjs"
start "snack-tycoon tunnel" cmd /k "cloudflared tunnel run snack-tycoon"
