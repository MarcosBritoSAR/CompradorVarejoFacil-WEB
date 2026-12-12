@echo off
chcp 65001 >nul
rem Cria atalhos na pasta Inicializar do Windows (abrem minimizados quando o usuario entra no Windows).
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Comprador Facil.lnk'); $s.TargetPath='%~dp0iniciar-servidor.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
if errorlevel 1 (echo Nao foi possivel criar o atalho do servidor.) else (echo Pronto: o servidor vai iniciar sozinho quando este usuario entrar no Windows.)
echo.
echo O acesso pela internet (Tailscale) e um servico do Windows e ja liga sozinho. Veja configurar-tailscale.bat.
:fim
pause
