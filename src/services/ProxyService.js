const axios = require('axios');
const Queue = require('bull');
const logger = require('../utils/logger');
const CacheService = require('./CacheService');
const CircuitBreaker = require('../utils/CircuitBreaker');
const RateLimiter = require('../utils/RateLimiter');

class ProxyService {
  constructor() {
    this.clientId = process.env.CLIENT_ID;
    this.externalApiUrl = process.env.EXTERNAL_API_URL || 'https://score.hsborges.dev';
    this.queueMaxSize = parseInt(process.env.QUEUE_MAX_SIZE) || 100;
    this.queueTimeout = parseInt(process.env.QUEUE_TIMEOUT_MS) || 30000;
    
    this.cache = new CacheService();
    this.rateLimiter = new RateLimiter();
    this.circuitBreaker = new CircuitBreaker();
    
    this.requestQueue = null;
    this.metrics = {
      totalRequests: 0,
      cachedResponses: 0,
      queuedRequests: 0,
      failedRequests: 0,
      penaltiesIncurred: 0
    };
  }

  async initialize() {
    logger.info('Inicializando ProxyService...');
    
    if (!this.clientId) {
      throw new Error('CLIENT_ID não configurado');
    }

    await this.cache.initialize();
    
    this.requestQueue = new Queue('api requests', {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT || 6379,
        password: process.env.REDIS_PASSWORD || undefined
      }
    });

    this.requestQueue.process(1, this.processQueuedRequest.bind(this));
    
    this.requestQueue.on('completed', (job, result) => {
      logger.debug('Job completado', { jobId: job.id });
    });

    this.requestQueue.on('failed', (job, err) => {
      logger.error('Job falhou', { jobId: job.id, error: err.message });
      this.metrics.failedRequests++;
    });

    logger.info('ProxyService inicializado com sucesso');
  }

  async processRequest(queryParams) {
    this.metrics.totalRequests++;
    
    const cacheKey = this.generateCacheKey(queryParams);
    
    const cachedResult = await this.cache.get(cacheKey);
    if (cachedResult) {
      logger.debug('Resposta encontrada no cache', { cacheKey });
      this.metrics.cachedResponses++;
      return JSON.parse(cachedResult);
    }

    const queueSize = await this.requestQueue.count();
    if (queueSize >= this.queueMaxSize) {
      const error = new Error('Fila cheia');
      error.code = 'QUEUE_FULL';
      throw error;
    }

    logger.info('Adicionando requisição à fila', { queueSize: queueSize + 1 });
    this.metrics.queuedRequests++;
    
    const job = await this.requestQueue.add('apiRequest', {
      queryParams,
      cacheKey,
      timestamp: Date.now()
    }, {
      removeOnComplete: 10,
      removeOnFail: 10
    });

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const error = new Error('Timeout na requisição');
        error.code = 'TIMEOUT';
        reject(error);
      }, this.queueTimeout);

      job.finished().then(result => {
        clearTimeout(timeout);
        resolve(result);
      }).catch(error => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  async processQueuedRequest(job) {
    const { queryParams, cacheKey } = job.data;
    
    logger.debug('Processando requisição da fila', { jobId: job.id, queryParams });

    try {
      await this.rateLimiter.waitForSlot();

      if (this.circuitBreaker.isOpen()) {
        logger.warn('Circuit breaker aberto, usando fallback');
        return this.getFallbackResponse(queryParams);
      }

      const result = await this.makeExternalRequest(queryParams);
      
      await this.cache.set(cacheKey, JSON.stringify(result));
      
      this.circuitBreaker.onSuccess();
      
      return result;

    } catch (error) {
      logger.error('Erro ao processar requisição', { error: error.message, jobId: job.id });
      
      this.circuitBreaker.onFailure();
      
      throw error;
    }
  }

  async makeExternalRequest(queryParams) {
    const url = ${this.externalApiUrl}/score;
    const params = { ...queryParams, clientId: this.clientId };
    
    logger.debug('Fazendo requisição para API externa', { url, params });

    try {
      const response = await axios.get(url, {
        params,
        timeout: 10000,
        headers: {
          'User-Agent': 'Internal-Proxy-Service/1.0.0'
        }
      });

      return response.data;

    } catch (error) {
      if (error.response && error.response.status === 429) {
        logger.warn('Rate limit excedido, penalty aplicada');
        this.metrics.penaltiesIncurred++;
        
        const penaltyDelay = parseInt(process.env.PENALTY_DELAY_MS) || 2000;
        await new Promise(resolve => setTimeout(resolve, penaltyDelay));
      }

      throw error;
    }
  }

  getFallbackResponse(queryParams) {
    logger.info('Retornando resposta de fallback');
    
    return {
      error: 'Serviço temporariamente indisponível',
      code: 'SERVICE_UNAVAILABLE',
      fallback: true,
      queryParams
    };
  }

  generateCacheKey(queryParams) {
    const sorted = Object.keys(queryParams).sort().reduce((obj, key) => {
      obj[key] = queryParams[key];
      return obj;
    }, {});
    
    return score:;
  }

  getMetrics() {
    return {
      ...this.metrics,
      queueSize: this.requestQueue ? this.requestQueue.count() : 0,
      circuitBreakerState: this.circuitBreaker.getState(),
      cacheStats: this.cache.getStats()
    };
  }

  async shutdown() {
    logger.info('Fazendo shutdown do ProxyService...');
    
    if (this.requestQueue) {
      await this.requestQueue.close();
    }
    
    await this.cache.shutdown();
    
    logger.info('ProxyService finalizado');
  }
}

module.exports = ProxyService;
