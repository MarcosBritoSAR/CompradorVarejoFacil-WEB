@echo off
chcp 65001 >nul
cd /d "%~dp0"
node src\gerar-certificado.mjs %*
pause
