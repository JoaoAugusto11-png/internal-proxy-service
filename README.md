# Internal Proxy Service

Serviço de proxy interno para gerenciar rate limiting de APIs externas, desenvolvido para o desafio técnico de Padrões de Projeto.

##  Objetivo

Implementar um proxy resiliente que:
- Respeite o rate limit de 1 requisição/segundo da API externa
- Gerencie picos de requisições internas sem violar limites externos
- Minimize latência e penalidades 
- Forneça observabilidade completa

##  Arquitetura

### Padrões de Projeto Utilizados

1. **Proxy Pattern** - O serviço atua como intermediário transparente
2. **Circuit Breaker** - Proteção contra falhas em cascata
3. **Strategy Pattern** - Diferentes políticas de cache e fila
4. **Observer Pattern** - Sistema de métricas e logging
5. **Singleton Pattern** - Gerenciadores de recursos (Redis, Logger)

### Componentes Principais

`
        
   Clients        Proxy Service External API    
 (Internal Apps)        (Express)      score.hsborges   
        
                              
                    
                                      
              
               Queue     Cache   Metrics
              (Bull)    (Redis)  (Prom) 
              
`

### Fluxo de Requisições

1. Cliente faz requisição para /proxy/score
2. Verificação de cache (Redis/Memory)
3. Se não cached, adiciona à fila (Bull Queue)
4. Rate Limiter controla 1 req/s para API externa
5. Circuit Breaker protege contra falhas
6. Resposta é cacheada e retornada

##  Como Executar

### Pré-requisitos

- Node.js 18+
- Redis (opcional - usa cache em memória se não disponível)
- Docker (opcional)

### Configuração

1. Clone o repositório e instale dependências:
`ash
npm install
`

2. Configure variáveis de ambiente:
`ash
cp .env.example .env
# Edite o .env com suas configurações
`

3. Configure o CLIENT_ID:
`ash
# No .env
CLIENT_ID=seu_client_id_aqui
`

### Execução Local

`ash
# Com Redis local
npm run dev

# Sem Redis (cache em memória)
NODE_ENV=development npm start
`

### Execução com Docker

`ash
# Subir Redis + Proxy Service
docker-compose up -d

# Ver logs
docker-compose logs -f proxy-service
`

##  Endpoints

### GET /proxy/score
Proxy para a API externa de scores.

**Parâmetros:** Os mesmos da API original (sem clientId)

**Exemplo:**
`ash
curl "http://localhost:3000/proxy/score?user=123&game=chess"
`

### GET /health
Health check do serviço (liveness + readiness).

**Resposta:**
`json
{
  "status": "healthy",
  "uptime": {"seconds": 120, "human": "2m"},
  "services": {"ProxyService": {"status": "healthy"}},
  "memory": {"heapUsed": "45MB"}
}
`

### GET /metrics
Métricas no formato Prometheus.

**Métricas principais:**
- http_requests_total - Total de requisições HTTP
- proxy_queue_size - Tamanho atual da fila
- proxy_cache_hits_total - Cache hits
- proxy_rate_limit_penalties_total - Penalidades

##  Testes

### Testes de Aceitação

`ash
# Com o serviço rodando
npm run test:acceptance
`

Os testes verificam:
1.  Health check básico
2.  Controle de rajadas (20 req em 1s)
3.  Sistema de cache funcionando
4.  Métricas e observabilidade

### Cenários de Teste Manual

#### 1. Rajada Controlada
`ash
# Terminal 1 - Monitorar métricas
watch -n 1 "curl -s http://localhost:3000/metrics | grep proxy_queue_size"

# Terminal 2 - Disparar 20 requisições
for i in {1..20}; do curl "http://localhost:3000/proxy/score?test=burst&id=" & done
`

**Resultado esperado:** Fila cresce mas estabiliza, ~1 req/s para upstream.

#### 2. Teste de Cache
`ash
# Primeira requisição (lenta)
time curl "http://localhost:3000/proxy/score?user=test123"

# Segunda requisição (rápida - cache hit)
time curl "http://localhost:3000/proxy/score?user=test123"
`

#### 3. Observabilidade
`ash
# Ver métricas Prometheus
curl http://localhost:3000/metrics

# Ver health status
curl http://localhost:3000/health | jq
`

##  Configuração Avançada

### Variáveis de Ambiente

`ash
# Servidor
PORT=3000
NODE_ENV=production

# API Externa
CLIENT_ID=your_client_id
EXTERNAL_API_URL=https://score.hsborges.dev
RATE_LIMIT_PER_SECOND=1
PENALTY_DELAY_MS=2000

# Cache
CACHE_TTL_SECONDS=300
CACHE_MAX_SIZE=1000

# Fila
QUEUE_MAX_SIZE=100
QUEUE_TIMEOUT_MS=30000

# Circuit Breaker
CIRCUIT_BREAKER_FAILURE_THRESHOLD=5
CIRCUIT_BREAKER_RESET_TIMEOUT_MS=60000

# Redis
REDIS_URL=redis://localhost:6379
`

### Políticas de Configuração

#### Cache Strategy
- **TTL**: 5 minutos (configurável)
- **Eviction**: LRU para cache em memória
- **Fallback**: Cache em memória se Redis falhar

#### Queue Strategy
- **Type**: FIFO (Bull Queue)
- **Max Size**: 100 (configurável)
- **Timeout**: 30s por requisição
- **Backpressure**: Rejeita se fila cheia

#### Circuit Breaker
- **Failure Threshold**: 5 falhas consecutivas
- **Reset Timeout**: 60 segundos
- **States**: Closed  Open  Half-Open

##  Observabilidade

### Logs Estruturados (Winston)
`json
{
  "timestamp": "2024-01-27T10:30:00.000Z",
  "level": "info", 
  "message": "Requisição processada",
  "service": "internal-proxy",
  "duration": 1250,
  "cacheHit": false
}
`

### Métricas (Prometheus)
- Request rates, latências, erros
- Tamanho da fila em tempo real  
- Taxa de cache hit/miss
- Estado do circuit breaker
- Contagem de penalidades

### Dashboard Sugerido
Use Grafana com as métricas Prometheus:
`
- Panel 1: Request Rate & Latency
- Panel 2: Queue Size Over Time  
- Panel 3: Cache Hit Rate
- Panel 4: Circuit Breaker State
- Panel 5: Error Rate & Penalties
`

##  Decisões Técnicas

###  Padrões Adotados

1. **Proxy Pattern** - Interface transparente, clientId abstraído
2. **Circuit Breaker** - Proteção contra cascading failures  
3. **Rate Limiting** - Token bucket para 1 req/s exato
4. **Caching** - Redis primário, memória como fallback
5. **Queue** - Bull Queue para backpressure management

###  Padrões Rejeitados

1. **Load Balancer** - API única, sem necessidade
2. **Event Sourcing** - Complexidade desnecessária
3. **SAGA Pattern** - Não há transações distribuídas
4. **Command Pattern** - Queue já abstrai execução

### Trade-offs

| Aspecto | Escolha | Alternativa | Justificativa |
|---------|---------|-------------|---------------|
| Cache | Redis | Só memória | Persistência entre restarts |
| Queue | Bull | DIY | Robustez, observabilidade |
| Logs | Winston | Console | Estruturação, níveis |
| Metrics | Prometheus | DIY | Padrão de mercado |

##  Tratamento de Erros

### Cenários Cobertos

1. **API Externa Indisponível**  Circuit breaker + fallback
2. **Rate Limit Excedido**  Penalty delay automático  
3. **Fila Cheia**  HTTP 503 + backpressure
4. **Timeout**  HTTP 408 + cleanup
5. **Redis Down**  Fallback para cache em memória

### Políticas de Retry
- **Circuit Breaker**: Retry automático após timeout
- **Rate Limit**: Penalty + retry com delay
- **Network Errors**: 3 tentativas com exponential backoff

##  Performance

### Benchmarks Esperados
- **Throughput**: ~60 req/min sustentado (1 req/s)
- **Latência P50**: <100ms (cache hit), <2s (cache miss)  
- **Latência P99**: <5s (incluindo queue wait)
- **Memory**: <100MB RSS em carga normal

### Limites e Escalabilidade
- **Queue Size**: 100 requisições (configurável)
- **Cache Size**: 1000 entradas ou TTL (configurável)
- **Concurrent Clients**: Limitado pela fila, não pelo servidor

##  Monitoramento

### Alertas Sugeridos
`yaml
# Grafana Alerts
- Queue size > 80: WARNING
- Queue size > 95: CRITICAL  
- Error rate > 5%: WARNING
- Circuit breaker OPEN: WARNING
- Memory usage > 200MB: WARNING
`

### Health Checks
- **Liveness**: /health - processo vivo
- **Readiness**: /health - pronto para tráfego
- **Deep Check**: Testa Redis + API externa

##  Deploy

### Produção
`ash
# Build da imagem
docker build -t internal-proxy:latest .

# Deploy com compose
CLIENT_ID=xxx docker-compose up -d

# Health check
curl http://localhost:3000/health
`

### Kubernetes (exemplo)
`yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: internal-proxy
spec:
  replicas: 3
  template:
    spec:
      containers:
      - name: proxy
        image: internal-proxy:latest
        env:
        - name: CLIENT_ID
          valueFrom:
            secretKeyRef:
              name: api-secrets
              key: client-id
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
        readinessProbe:
          httpGet:
            path: /health
            port: 3000
`

##  Contribuição

1. Fork o projeto
2. Crie branch feature (git checkout -b feature/nova-funcionalidade)  
3. Commit suas mudanças (git commit -am 'Adiciona nova funcionalidade')
4. Push para branch (git push origin feature/nova-funcionalidade)
5. Abra Pull Request

##  Licença

MIT License - veja [LICENSE](LICENSE) para detalhes.

##  Suporte

- **Issues**: GitHub Issues
- **Docs**: Este README + código comentado  
- **Logs**: Verifique logs/ directory
- **Metrics**: GET /metrics endpoint

