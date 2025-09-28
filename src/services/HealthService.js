const logger = require('../utils/logger');

class HealthService {
  constructor() {
    this.services = [];
    this.startTime = Date.now();
  }

  async initialize(services = []) {
    this.services = services;
    logger.info('HealthService inicializado');
  }

  async getHealthStatus() {
    const uptime = Date.now() - this.startTime;
    const checks = {};
    let overallStatus = 'healthy';

    // Check de cada serviço
    for (const service of this.services) {
      try {
        const serviceName = service.constructor.name;
        
        if (service.isHealthy) {
          checks[serviceName] = await service.isHealthy();
        } else {
          // Assumir saudável se não tem método de health check
          checks[serviceName] = { status: 'healthy' };
        }

        if (checks[serviceName].status !== 'healthy') {
          overallStatus = 'unhealthy';
        }
        
      } catch (error) {
        const serviceName = service.constructor.name;
        checks[serviceName] = { 
          status: 'unhealthy', 
          error: error.message 
        };
        overallStatus = 'unhealthy';
        
        logger.error(Health check falhou para , { error: error.message });
      }
    }

    // Checks básicos do sistema
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    const systemChecks = {
      memory: {
        status: memoryUsage.heapUsed < 500 * 1024 * 1024 ? 'healthy' : 'warning', // 500MB
        heapUsed: ${Math.round(memoryUsage.heapUsed / 1024 / 1024)}MB,
        heapTotal: ${Math.round(memoryUsage.heapTotal / 1024 / 1024)}MB
      },
      uptime: {
        status: 'healthy',
        seconds: Math.round(uptime / 1000),
        human: this.formatUptime(uptime)
      }
    };

    if (systemChecks.memory.status === 'warning') {
      overallStatus = 'warning';
    }

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptime: systemChecks.uptime,
      memory: systemChecks.memory,
      services: checks,
      version: process.env.npm_package_version || '1.0.0'
    };
  }

  formatUptime(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return ${days}d h m;
    if (hours > 0) return ${hours}h m s;
    if (minutes > 0) return ${minutes}m s;
    return ${seconds}s;
  }

  // Liveness probe - sempre deve retornar healthy se o processo está rodando
  getLiveness() {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString()
    };
  }

  // Readiness probe - verifica se está pronto para receber tráfego
  async getReadiness() {
    try {
      const health = await this.getHealthStatus();
      
      return {
        status: health.status === 'unhealthy' ? 'not-ready' : 'ready',
        timestamp: new Date().toISOString(),
        services: health.services
      };
      
    } catch (error) {
      return {
        status: 'not-ready',
        timestamp: new Date().toISOString(),
        error: error.message
      };
    }
  }
}

module.exports = HealthService;
