#!/bin/bash

echo " Iniciando Internal Proxy Service..."

# Verificar se Node.js está instalado
if ! command -v node &> /dev/null; then
    echo " Node.js não encontrado. Instale Node.js 18+ primeiro."
    exit 1
fi

# Verificar se npm está instalado
if ! command -v npm &> /dev/null; then
    echo " npm não encontrado. Instale npm primeiro."
    exit 1
fi

# Instalar dependências se não existirem
if [ ! -d "node_modules" ]; then
    echo " Instalando dependências..."
    npm install
fi

# Verificar se .env existe
if [ ! -f ".env" ]; then
    echo "  Criando arquivo .env a partir do exemplo..."
    cp .env.example .env
    echo "  IMPORTANTE: Configure CLIENT_ID no arquivo .env antes de usar!"
fi

# Verificar se Redis está rodando (opcional)
if command -v redis-cli &> /dev/null; then
    if redis-cli ping &> /dev/null; then
        echo " Redis encontrado e funcionando"
    else
        echo "  Redis não encontrado - usando cache em memória"
    fi
else
    echo "  Redis não instalado - usando cache em memória"
fi

echo " Iniciando servidor..."
echo " Métricas: http://localhost:3000/metrics"
echo " Health: http://localhost:3000/health"
echo " Proxy: http://localhost:3000/proxy/score"
echo ""

npm run dev
