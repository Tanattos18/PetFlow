@echo off
rem Encerra o PetFlow iniciado pelo iniciar-petflow.bat (API, worker e painel).
rem Procura os processos do Node desta pasta e as janelas "npm run dev:..."
rem (funciona no Prompt de Comando e no Windows Terminal).
cd /d "%~dp0"
echo Encerrando o PetFlow...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$pasta = (Get-Location).Path;" ^
  "$alvos = Get-CimInstance Win32_Process | Where-Object {" ^
  "  ($_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine.Contains($pasta)) -or" ^
  "  ($_.Name -eq 'cmd.exe' -and $_.CommandLine -match 'npm run dev:(api|web|worker)')" ^
  "};" ^
  "foreach ($p in $alvos) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue };" ^
  "Start-Sleep -Seconds 2;" ^
  "$porta = Get-NetTCPConnection -State Listen -LocalPort 3000,3001 -ErrorAction SilentlyContinue;" ^
  "if ($porta) { Write-Host '[AVISO] Ainda ha algo usando as portas 3000/3001. Feche esse terminal manualmente.' }" ^
  "else { Write-Host ('PetFlow encerrado ({0} processos).' -f @($alvos).Count) }"
ping -n 5 127.0.0.1 >nul
