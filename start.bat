@echo off
echo  Iniciando Internal Proxy Service...

REM Verificar se Node.js está instalado
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo  Node.js não encontrado. Instale Node.js 18+ primeiro.
    pause
    exit /b 1
)

REM Verificar se npm está instalado  
where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo  npm não encontrado. Instale npm primeiro.
    pause
    exit /b 1
)

REM Instalar dependências se não existirem
if not exist "node_modules" (
    echo  Instalando dependências...
    npm install
)

REM Verificar se .env existe
if not exist ".env" (
    echo   Criando arquivo .env a partir do exemplo...
    copy .env.example .env
    echo   IMPORTANTE: Configure CLIENT_ID no arquivo .env antes de usar!
)

echo  Iniciando servidor...
echo  Métricas: http://localhost:3000/metrics
echo  Health: http://localhost:3000/health  
echo  Proxy: http://localhost:3000/proxy/score
echo.

npm run dev
pause
