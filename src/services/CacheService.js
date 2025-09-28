const redis = require('redis');
const logger = require('../utils/logger');

class CacheService {
  constructor() {
    this.client = null;
    this.ttl = parseInt(process.env.CACHE_TTL_SECONDS) || 300; // 5 minutos
    this.maxSize = parseInt(process.env.CACHE_MAX_SIZE) || 1000;
    this.memoryCache = new Map();
    this.useRedis = process.env.REDIS_URL || process.env.NODE_ENV === 'production';
    
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0
    };
  }

  async initialize() {
    if (this.useRedis) {
      try {
        this.client = redis.createClient({
          url: process.env.REDIS_URL || 'redis://localhost:6379',
          password: process.env.REDIS_PASSWORD
        });

        this.client.on('error', (err) => {
          logger.error('Erro no Redis', { error: err.message });
        });

        await this.client.connect();
        logger.info('Cache Redis conectado');
        
        // Testar conexão
        await this.client.ping();
        
      } catch (error) {
        logger.warn('Erro ao conectar Redis, usando cache em memória', { error: error.message });
        this.client = null;
        this.useRedis = false;
      }
    } else {
      logger.info('Usando cache em memória');
    }
  }

  async get(key) {
    try {
      let value;
      
      if (this.client && this.useRedis) {
        value = await this.client.get(key);
      } else {
        const cached = this.memoryCache.get(key);
        if (cached && cached.expiry > Date.now()) {
          value = cached.value;
        } else if (cached) {
          this.memoryCache.delete(key);
          value = null;
        }
      }

      if (value) {
        this.stats.hits++;
        logger.debug('Cache hit', { key });
        return value;
      } else {
        this.stats.misses++;
        logger.debug('Cache miss', { key });
        return null;
      }
      
    } catch (error) {
      logger.error('Erro ao buscar no cache', { key, error: error.message });
      this.stats.misses++;
      return null;
    }
  }

  async set(key, value, customTtl = null) {
    try {
      const ttlToUse = customTtl || this.ttl;
      
      if (this.client && this.useRedis) {
        await this.client.setEx(key, ttlToUse, value);
      } else {
        // Cache em memória com LRU
        if (this.memoryCache.size >= this.maxSize) {
          const firstKey = this.memoryCache.keys().next().value;
          this.memoryCache.delete(firstKey);
          this.stats.evictions++;
        }
        
        this.memoryCache.set(key, {
          value,
          expiry: Date.now() + (ttlToUse * 1000)
        });
      }

      this.stats.sets++;
      logger.debug('Cache set', { key, ttl: ttlToUse });
      
    } catch (error) {
      logger.error('Erro ao salvar no cache', { key, error: error.message });
    }
  }

  async delete(key) {
    try {
      if (this.client && this.useRedis) {
        await this.client.del(key);
      } else {
        this.memoryCache.delete(key);
      }
      
      logger.debug('Cache delete', { key });
      
    } catch (error) {
      logger.error('Erro ao deletar do cache', { key, error: error.message });
    }
  }

  async clear() {
    try {
      if (this.client && this.useRedis) {
        await this.client.flushAll();
      } else {
        this.memoryCache.clear();
      }
      
      logger.info('Cache limpo');
      
    } catch (error) {
      logger.error('Erro ao limpar cache', { error: error.message });
    }
  }

  getStats() {
    const hitRate = this.stats.hits + this.stats.misses > 0 
      ? (this.stats.hits / (this.stats.hits + this.stats.misses) * 100).toFixed(2)
      : 0;

    return {
      ...this.stats,
      hitRate: ${hitRate}%,
      size: this.client ? 'N/A (Redis)' : this.memoryCache.size,
      type: this.client ? 'Redis' : 'Memory'
    };
  }

  async shutdown() {
    if (this.client) {
      await this.client.disconnect();
      logger.info('Cache Redis desconectado');
    }
    
    this.memoryCache.clear();
  }
}

module.exports = CacheService;
