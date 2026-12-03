@echo off
setlocal
rem ============================================================
rem  PetFlow - inicia API, worker do WhatsApp e painel web e
rem  abre o navegador JA LOGADO (com DEMO_AUTOLOGIN_ENABLED=true
rem  no .env) ou na tela de login.
rem  Para fechar tudo: parar-petflow.bat (ou feche as 3 janelas)
rem ============================================================
cd /d "%~dp0"
title PetFlow - inicializacao
set "ENDERECO=http://localhost:3000"
findstr /R /C:"^DEMO_AUTOLOGIN_ENABLED=true" .env >nul 2>nul
if not errorlevel 1 set "ENDERECO=http://localhost:3000/api/auth/demo-login"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado. Instale a versao 20 ou mais nova: https://nodejs.org
  goto :falha
)

if not exist ".env" (
  echo [ERRO] Arquivo .env nao encontrado nesta pasta.
  echo        Copie .env.example para .env e preencha a linha DATABASE_URL.
  goto :falha
)

netstat -ano | findstr /R /C:":3001 .*LISTENING" >nul
if not errorlevel 1 (
  echo O PetFlow ja parece estar rodando ^(porta 3001 ocupada^). Abrindo o navegador...
  start "" "%ENDERECO%"
  exit /b 0
)

if not exist "node_modules" (
  echo Instalando dependencias ^(so na primeira vez, pode levar alguns minutos^)...
  call npm install
  if errorlevel 1 goto :falha
)

echo Aplicando atualizacoes do banco de dados...
call npm run db:deploy
if errorlevel 1 (
  echo [ERRO] Nao foi possivel atualizar o banco. Confira se o PostgreSQL esta ligado
  echo        e se a DATABASE_URL do .env esta correta.
  goto :falha
)

echo Iniciando os servicos em 3 janelas...
start "PetFlow - API (porta 3001)" cmd /k npm run dev:api
start "PetFlow - Worker do WhatsApp" cmd /k npm run dev:worker
start "PetFlow - Painel (porta 3000)" cmd /k npm run dev:web

echo Aguardando o sistema ficar pronto ^(ate 3 minutos^)...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$limite = (Get-Date).AddMinutes(3);" ^
  "while ((Get-Date) -lt $limite) {" ^
  "  try {" ^
  "    $api = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://127.0.0.1:3001/health;" ^
  "    $web = Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 http://127.0.0.1:3000/login;" ^
  "    if ($api.StatusCode -eq 200 -and $web.StatusCode -eq 200) { exit 0 }" ^
  "  } catch { }" ^
  "  Start-Sleep -Seconds 2" ^
  "}; exit 1"
if errorlevel 1 (
  echo [AVISO] O sistema demorou para responder. Veja as janelas "PetFlow - ..." para erros.
  echo         Se aparecerem prontas depois, abra http://localhost:3000 no navegador.
  pause
  exit /b 1
)

echo.
echo PetFlow pronto em http://localhost:3000 - abrindo o navegador...
start "" "%ENDERECO%"
ping -n 9 127.0.0.1 >nul
exit /b 0

:falha
echo.
pause
exit /b 1
