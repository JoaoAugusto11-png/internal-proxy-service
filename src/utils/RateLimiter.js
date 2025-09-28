const logger = require('./logger');

class RateLimiter {
  constructor() {
    this.requestsPerSecond = parseInt(process.env.RATE_LIMIT_PER_SECOND) || 1;
    this.lastRequestTime = 0;
    this.requestCount = 0;
    this.windowStart = Date.now();
    this.penaltyUntil = 0;
  }

  async waitForSlot() {
    const now = Date.now();
    
    // Verificar se ainda estamos em penalty
    if (now < this.penaltyUntil) {
      const waitTime = this.penaltyUntil - now;
      logger.warn(Aguardando fim da penalty: ms);
      await this.sleep(waitTime);
    }

    // Reset da janela se passou 1 segundo
    if (now - this.windowStart >= 1000) {
      this.requestCount = 0;
      this.windowStart = now;
    }

    // Se já atingiu o limite na janela atual, aguardar
    if (this.requestCount >= this.requestsPerSecond) {
      const waitTime = 1000 - (now - this.windowStart);
      if (waitTime > 0) {
        logger.debug(Rate limit atingido, aguardando ms);
        await this.sleep(waitTime);
        
        // Reset após aguardar
        this.requestCount = 0;
        this.windowStart = Date.now();
      }
    }

    // Registrar requisição
    this.requestCount++;
    this.lastRequestTime = Date.now();
    
    logger.debug('Slot de rate limit concedido', { 
      count: this.requestCount, 
      limit: this.requestsPerSecond 
    });
  }

  applyPenalty() {
    const penaltyDuration = parseInt(process.env.PENALTY_DELAY_MS) || 2000;
    this.penaltyUntil = Date.now() + penaltyDuration;
    
    logger.warn(Penalty aplicada: ms);
  }

  getStatus() {
    const now = Date.now();
    
    return {
      requestsPerSecond: this.requestsPerSecond,
      currentCount: this.requestCount,
      windowStart: this.windowStart,
      timeUntilReset: Math.max(0, 1000 - (now - this.windowStart)),
      inPenalty: now < this.penaltyUntil,
      penaltyTimeRemaining: Math.max(0, this.penaltyUntil - now)
    };
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = RateLimiter;
