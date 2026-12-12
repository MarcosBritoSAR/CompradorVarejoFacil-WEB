@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Liga o endereco fixo de internet (Tailscale Funnel). So precisa rodar uma vez: ele volta sozinho apos reiniciar.
rem Para desligar: configurar-tailscale.bat desligar
node --disable-warning=ExperimentalWarning src\tailscale.mjs %*
pause