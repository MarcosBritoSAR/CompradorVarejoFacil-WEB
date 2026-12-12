@echo off
chcp 65001 >nul
rem Instala o Tailscale (endereco fixo e gratuito de internet) pelo winget e conecta este computador a conta.
rem So precisa rodar uma vez. O Tailscale vira um servico do Windows e liga sozinho com o computador.
winget install --id Tailscale.Tailscale -e --accept-package-agreements --accept-source-agreements
if errorlevel 1 echo Se o winget falhou, baixe o instalador em https://tailscale.com/download/windows e rode de novo.
echo.
echo Agora vai aparecer um link. Abra no navegador e entre na conta Tailscale da loja.
"C:\Program Files\Tailscale\tailscale.exe" up --unattended --hostname=comprador-facil
echo.
echo Conectado. Rode agora o configurar-tailscale.bat.
pause