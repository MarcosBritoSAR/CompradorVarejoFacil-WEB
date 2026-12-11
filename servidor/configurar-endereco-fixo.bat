@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Endereco fixo de internet para o Comprador Facil.
echo Precisa de uma conta Cloudflare com o dominio da loja ja adicionado.
echo.
set /p HOST=Digite o endereco desejado (ex.: comprador.seudominio.com.br): 
node --disable-warning=ExperimentalWarning src\configurar-tunel.mjs %HOST%
pause
