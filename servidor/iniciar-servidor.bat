@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist .env (
  copy .env.exemplo .env >nul
  echo Arquivo .env criado. Preencha VAREJO_USUARIO e VAREJO_SENHA e rode de novo.
  notepad .env
  pause
  exit /b
)
node --disable-warning=ExperimentalWarning src\servidor.mjs
pause
