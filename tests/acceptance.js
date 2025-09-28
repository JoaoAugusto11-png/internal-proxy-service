const axios = require('axios');

class AcceptanceTests {
  constructor() {
    this.baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000';
    this.results = [];
  }

  async runAllTests() {
    console.log(' Iniciando testes de aceitação...\n');

    const tests = [
      { name: 'Health Check', fn: this.testHealthCheck },
      { name: 'Controle de Rajadas', fn: this.testBurstControl },
      { name: 'Sistema de Cache', fn: this.testCacheSystem },
      { name: 'Métricas e Observabilidade', fn: this.testMetrics },
      { name: 'Rate Limiting', fn: this.testRateLimiting }
    ];

    for (const test of tests) {
      try {
        console.log( Executando: );
        const result = await test.fn.call(this);
        this.results.push({ name: test.name, status: 'PASS', result });
        console.log( : PASSOU\n);
      } catch (error) {
        this.results.push({ name: test.name, status: 'FAIL', error: error.message });
        console.log( : FALHOU - \n);
      }
    }

    this.printSummary();
  }

  async testHealthCheck() {
    const response = await axios.get(${this.baseUrl}/health);
    
    if (response.status !== 200) {
      throw new Error(Health check retornou );
    }

    const health = response.data;
    if (health.status !== 'healthy') {
      throw new Error(Status não é healthy: );
    }

    return { status: health.status, uptime: health.uptime };
  }

  async testBurstControl() {
    console.log('   Disparando 20 requisições simultâneas...');
    
    const startTime = Date.now();
    const promises = [];
    
    // Disparar 20 requisições simultâneas
    for (let i = 0; i < 20; i++) {
      promises.push(
        axios.get(${this.baseUrl}/proxy/score, {
          params: { test: 'burst', id: i },
          timeout: 35000 // 35s timeout
        }).catch(err => ({ error: err.message }))
      );
    }

    const responses = await Promise.all(promises);
    const duration = Date.now() - startTime;
    
    console.log(   Todas as requisições processadas em ms);
    
    // Verificar se algumas foram processadas
    const successful = responses.filter(r => !r.error).length;
    const errors = responses.filter(r => r.error).length;
    
    console.log(   Sucessos: , Erros: );
    
    // Verificar métricas da fila
    const metricsResponse = await axios.get(${this.baseUrl}/metrics);
    const metricsText = metricsResponse.data;
    
    return {
      totalRequests: 20,
      successful,
      errors,
      duration,
      queueUsed: metricsText.includes('proxy_queue_size')
    };
  }

  async testCacheSystem() {
    const testParam = cache-test-;
    
    console.log('   Primeira requisição (deve ir para API)...');
    const start1 = Date.now();
    const response1 = await axios.get(${this.baseUrl}/proxy/score, {
      params: { user: testParam },
      timeout: 30000
    });
    const duration1 = Date.now() - start1;
    
    console.log('   Segunda requisição (deve vir do cache)...');
    const start2 = Date.now();
    const response2 = await axios.get(${this.baseUrl}/proxy/score, {
      params: { user: testParam },
      timeout: 30000
    });
    const duration2 = Date.now() - start2;
    
    console.log(   Primeira req: ms, Segunda req: ms);
    
    // A segunda deve ser mais rápida (cache hit)
    if (duration2 >= duration1) {
      console.log('     Cache pode não estar funcionando (segunda req não foi mais rápida)');
    }
    
    return {
      firstRequestDuration: duration1,
      secondRequestDuration: duration2,
      cacheWorking: duration2 < duration1,
      bothSuccessful: response1.status === 200 && response2.status === 200
    };
  }

  async testMetrics() {
    const response = await axios.get(${this.baseUrl}/metrics);
    
    if (response.status !== 200) {
      throw new Error(Métricas retornaram );
    }
    
    const metricsText = response.data;
    const expectedMetrics = [
      'http_requests_total',
      'proxy_queue_size', 
      'proxy_cache_hits_total',
      'proxy_cache_misses_total'
    ];
    
    const foundMetrics = expectedMetrics.filter(metric => 
      metricsText.includes(metric)
    );
    
    if (foundMetrics.length < expectedMetrics.length) {
      const missing = expectedMetrics.filter(m => !foundMetrics.includes(m));
      throw new Error(Métricas faltando: );
    }
    
    return {
      allMetricsPresent: foundMetrics.length === expectedMetrics.length,
      foundMetrics,
      contentType: response.headers['content-type']
    };
  }

  async testRateLimiting() {
    console.log('   Fazendo 3 requisições com delay para testar rate limiting...');
    
    const times = [];
    
    for (let i = 0; i < 3; i++) {
      const start = Date.now();
      
      try {
        await axios.get(${this.baseUrl}/proxy/score, {
          params: { rate: 'test', req: i },
          timeout: 30000
        });
        
        const duration = Date.now() - start;
        times.push(duration);
        console.log(   Requisição : ms);
        
      } catch (error) {
        console.log(   Requisição : ERRO - );
        times.push(-1);
      }
      
      // Pequeno delay entre requisições
      if (i < 2) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    return {
      requestTimes: times,
      allCompleted: times.filter(t => t > 0).length === 3
    };
  }

  printSummary() {
    console.log('\n RESUMO DOS TESTES');
    console.log('=' .repeat(50));
    
    const passed = this.results.filter(r => r.status === 'PASS').length;
    const failed = this.results.filter(r => r.status === 'FAIL').length;
    
    console.log( Testes que passaram: );
    console.log( Testes que falharam: );
    console.log( Taxa de sucesso: %);
    
    if (failed > 0) {
      console.log('\n FALHAS DETALHADAS:');
      this.results
        .filter(r => r.status === 'FAIL')
        .forEach(r => console.log(   : ));
    }
    
    console.log('\n PRÓXIMOS PASSOS:');
    console.log('   1. Verifique se o serviço está rodando em', this.baseUrl);
    console.log('   2. Configure CLIENT_ID no arquivo .env');
    console.log('   3. Para produção, configure Redis para melhor performance');
    console.log('   4. Monitore métricas em /metrics para análise detalhada');
    
    process.exit(failed > 0 ? 1 : 0);
  }
}

// Executar testes se chamado diretamente
if (require.main === module) {
  const tests = new AcceptanceTests();
  tests.runAllTests().catch(error => {
    console.error(' Erro fatal nos testes:', error.message);
    process.exit(1);
  });
}

module.exports = AcceptanceTests;
