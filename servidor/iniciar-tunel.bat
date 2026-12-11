@echo off
chcp 65001 >nul
title Comprador Facil - acesso pela internet
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning src\tunel.mjs
pause
