@echo off
chcp 65001 >nul
rem Instala o cloudflared (programa oficial da Cloudflare) pelo winget do Windows. So precisa rodar uma vez.
winget install --id Cloudflare.cloudflared -e
if errorlevel 1 (echo Nao foi possivel instalar pelo winget. Baixe o instalador em https://github.com/cloudflare/cloudflared/releases) else (echo cloudflared instalado. Feche esta janela e rode o iniciar-tunel.bat.)
pause
