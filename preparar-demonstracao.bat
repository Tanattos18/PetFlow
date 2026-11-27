@echo off
setlocal
rem ============================================================
rem  PetFlow - prepara a demonstracao "Mundo Pet"
rem  APAGA TODOS OS DADOS do banco configurado no .env e carrega
rem  os dados de exemplo com datas a partir de HOJE (o quadro do
rem  dia fica cheio). Use so no banco de desenvolvimento/demonstracao.
rem ============================================================
cd /d "%~dp0"
title PetFlow - preparar demonstracao

if not exist ".env" (
  echo [ERRO] Arquivo .env nao encontrado nesta pasta.
  goto :falha
)

netstat -ano | findstr /R /C:":3001 .*LISTENING" >nul
if not errorlevel 1 (
  echo [ERRO] O PetFlow esta rodando. Rode parar-petflow.bat antes.
  goto :falha
)

for /f "usebackq delims=" %%B in (`powershell -NoProfile -Command "$l = Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1; if ($l -match '/([^/?]+)(\?|$)') { $Matches[1] }"`) do set "BANCO=%%B"
if "%BANCO%"=="" (
  echo [ERRO] Nao encontrei a DATABASE_URL no .env.
  goto :falha
)

echo.
echo ATENCAO: todos os dados do banco "%BANCO%" serao APAGADOS e substituidos
echo pela demonstracao Mundo Pet.
set /p CONFIRMA=Digite SIM para continuar:
if /i not "%CONFIRMA%"=="SIM" (
  echo Cancelado. Nada foi alterado.
  goto :fim
)

if not exist "node_modules" (
  call npm install
  if errorlevel 1 goto :falha
)

echo.
echo [1/3] Recriando o banco "%BANCO%"...
call npx prisma migrate reset --force --skip-seed --schema database/prisma/schema.prisma
if errorlevel 1 goto :falha

echo.
echo [2/3] Criando a empresa e o administrador...
set "BOOTSTRAP_COMPANY_NAME=Mundo Pet"
set "BOOTSTRAP_COMPANY_SLUG=mundo-pet"
set "BOOTSTRAP_ADMIN_NAME=Administrador Mundo Pet"
set "BOOTSTRAP_ADMIN_EMAIL=admin@mundopet.test"
set "BOOTSTRAP_ADMIN_PASSWORD=SenhaForte123!"
call npm run bootstrap:admin
if errorlevel 1 goto :falha

echo.
echo [3/3] Carregando os dados de demonstracao...
call npm run db:seed:demo -- --company=mundo-pet
if errorlevel 1 goto :falha

rem Liga a entrada automatica (o iniciar-petflow.bat abre ja logado).
findstr /R /C:"^DEMO_AUTOLOGIN_ENABLED=" .env >nul 2>nul
if errorlevel 1 (
  >>.env echo DEMO_AUTOLOGIN_ENABLED=true
) else (
  powershell -NoProfile -Command "$t = (Get-Content .env) -replace '^DEMO_AUTOLOGIN_ENABLED=.*$', 'DEMO_AUTOLOGIN_ENABLED=true'; [IO.File]::WriteAllLines((Resolve-Path .env).Path, [string[]]$t, (New-Object Text.UTF8Encoding($false)))"
)

echo.
echo Demonstracao pronta. Agora rode iniciar-petflow.bat ^(abre ja logado^).
echo   Administrador: admin@mundopet.test     / SenhaForte123!
echo   Atendente:     atendente@mundopet.test / SenhaForte123!
echo   Tosadora:      tosadora@mundopet.test  / SenhaForte123!
goto :fim

:falha
echo.
echo [ERRO] A preparacao nao terminou. Veja a mensagem acima.
:fim
echo.
pause
