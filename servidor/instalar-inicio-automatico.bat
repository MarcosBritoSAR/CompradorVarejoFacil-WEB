@echo off
chcp 65001 >nul
rem Cria atalhos na pasta Inicializar do Windows (abrem minimizados quando o usuario entra no Windows).
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Comprador Facil.lnk'); $s.TargetPath='%~dp0iniciar-servidor.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
if errorlevel 1 (echo Nao foi possivel criar o atalho do servidor.) else (echo Pronto: o servidor vai iniciar sozinho quando este usuario entrar no Windows.)
echo.
choice /M "Iniciar tambem o acesso pela internet (Cloudflare Tunnel)"
if errorlevel 2 goto fim
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Comprador Facil - Internet.lnk'); $s.TargetPath='%~dp0iniciar-tunel.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
if errorlevel 1 (echo Nao foi possivel criar o atalho do tunel.) else (echo Pronto: o acesso pela internet tambem vai iniciar sozinho.)
:fim
pause
