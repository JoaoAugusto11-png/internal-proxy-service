const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const logger = require('./utils/logger');
const ProxyService = require('./services/ProxyService');
const MetricsService = require('./services/MetricsService');
const HealthService = require('./services/HealthService');

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Inicializar serviços
const proxyService = new ProxyService();
const metricsService = new MetricsService();
const healthService = new HealthService();

// Middleware de métricas
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    metricsService.recordRequest(req.method, req.path, res.statusCode, duration);
  });
  next();
});

// Rotas principais
app.get('/proxy/score', async (req, res) => {
  try {
    logger.info('Recebida requisição para /proxy/score', { query: req.query });
    
    const result = await proxyService.processRequest(req.query);
    
    res.json(result);
  } catch (error) {
    logger.error('Erro ao processar requisição', { error: error.message, stack: error.stack });
    
    if (error.code === 'QUEUE_FULL') {
      return res.status(503).json({ 
        error: 'Fila cheia. Tente novamente mais tarde.',
        code: 'QUEUE_FULL'
      });
    }
    
    if (error.code === 'TIMEOUT') {
      return res.status(408).json({ 
        error: 'Timeout na requisição',
        code: 'TIMEOUT'
      });
    }
    
    res.status(500).json({ 
      error: 'Erro interno do servidor',
      code: 'INTERNAL_ERROR'
    });
  }
});

// Rota de métricas
app.get('/metrics', async (req, res) => {
  try {
    const metrics = await metricsService.getMetrics();
    res.set('Content-Type', metricsService.getContentType());
    res.send(metrics);
  } catch (error) {
    logger.error('Erro ao obter métricas', { error: error.message });
    res.status(500).json({ error: 'Erro ao obter métricas' });
  }
});

// Rota de health check
app.get('/health', async (req, res) => {
  try {
    const health = await healthService.getHealthStatus();
    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (error) {
    logger.error('Erro ao verificar health', { error: error.message });
    res.status(503).json({ 
      status: 'unhealthy', 
      error: 'Erro ao verificar health' 
    });
  }
});

// Rota de informações do serviço
app.get('/', (req, res) => {
  res.json({
    service: 'Internal Proxy Service',
    version: '1.0.0',
    endpoints: [
      'GET /proxy/score - Proxy para API externa',
      'GET /metrics - Métricas Prometheus',
      'GET /health - Health check'
    ]
  });
});

// Inicialização
async function startServer() {
  try {
    // Inicializar serviços
    await proxyService.initialize();
    await healthService.initialize([proxyService]);
    
    app.listen(port, () => {
      logger.info(`Servidor rodando na porta ${port}`, { port });
      logger.info('Endpoints disponíveis:', {
        score: `http://localhost:${port}/proxy/score`,
        metrics: `http://localhost:${port}/metrics`,
        health: `http://localhost:${port}/health`
      });
    });
  } catch (error) {
    logger.error('Erro ao inicializar servidor', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('Recebido SIGTERM, fazendo graceful shutdown...');
  await proxyService.shutdown();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('Recebido SIGINT, fazendo graceful shutdown...');
  await proxyService.shutdown();
  process.exit(0);
});

startServer();
