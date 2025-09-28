const promClient = require('prom-client');

class MetricsService {
  constructor() {
    // Configurar coleta padrão
    promClient.collectDefaultMetrics();

    // Métricas customizadas
    this.httpRequestsTotal = new promClient.Counter({
      name: 'http_requests_total',
      help: 'Total de requisições HTTP',
      labelNames: ['method', 'path', 'status_code']
    });

    this.httpRequestDuration = new promClient.Histogram({
      name: 'http_request_duration_ms',
      help: 'Duração das requisições HTTP em milissegundos',
      labelNames: ['method', 'path', 'status_code'],
      buckets: [1, 5, 15, 50, 100, 200, 300, 400, 500, 1000, 2000, 5000]
    });

    this.queueSize = new promClient.Gauge({
      name: 'proxy_queue_size',
      help: 'Tamanho atual da fila de requisições'
    });

    this.cacheHits = new promClient.Counter({
      name: 'proxy_cache_hits_total',
      help: 'Total de cache hits'
    });

    this.cacheMisses = new promClient.Counter({
      name: 'proxy_cache_misses_total',
      help: 'Total de cache misses'
    });

    this.externalApiCalls = new promClient.Counter({
      name: 'proxy_external_api_calls_total',
      help: 'Total de chamadas para API externa',
      labelNames: ['status']
    });

    this.rateLimitPenalties = new promClient.Counter({
      name: 'proxy_rate_limit_penalties_total',
      help: 'Total de penalidades por rate limiting'
    });

    this.circuitBreakerState = new promClient.Gauge({
      name: 'proxy_circuit_breaker_state',
      help: 'Estado do circuit breaker (0=fechado, 1=aberto, 2=meio-aberto)'
    });
  }

  recordRequest(method, path, statusCode, duration) {
    const labels = { method, path, status_code: statusCode };
    
    this.httpRequestsTotal.inc(labels);
    this.httpRequestDuration.observe(labels, duration);
  }

  updateQueueSize(size) {
    this.queueSize.set(size);
  }

  recordCacheHit() {
    this.cacheHits.inc();
  }

  recordCacheMiss() {
    this.cacheMisses.inc();
  }

  recordExternalApiCall(status) {
    this.externalApiCalls.inc({ status });
  }

  recordRateLimitPenalty() {
    this.rateLimitPenalties.inc();
  }

  updateCircuitBreakerState(state) {
    // 0 = fechado, 1 = aberto, 2 = meio-aberto
    const stateMap = { 'closed': 0, 'open': 1, 'half-open': 2 };
    this.circuitBreakerState.set(stateMap[state] || 0);
  }

  async getMetrics() {
    return promClient.register.metrics();
  }

  getContentType() {
    return promClient.register.contentType;
  }

  reset() {
    promClient.register.clear();
  }
}

module.exports = MetricsService;
