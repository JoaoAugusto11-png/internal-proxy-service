const logger = require('./logger');

class CircuitBreaker {
  constructor() {
    this.failureThreshold = parseInt(process.env.CIRCUIT_BREAKER_FAILURE_THRESHOLD) || 5;
    this.resetTimeout = parseInt(process.env.CIRCUIT_BREAKER_RESET_TIMEOUT_MS) || 60000;
    this.monitorTimeout = parseInt(process.env.CIRCUIT_BREAKER_MONITOR_TIMEOUT_MS) || 3000;
    
    this.state = 'closed'; // closed, open, half-open
    this.failureCount = 0;
    this.lastFailureTime = 0;
    this.nextAttemptTime = 0;
  }

  async execute(operation) {
    if (this.isOpen()) {
      throw new Error('Circuit breaker is open');
    }

    if (this.isHalfOpen()) {
      // No estado half-open, permitir apenas uma tentativa
      try {
        const result = await this.executeWithTimeout(operation);
        this.onSuccess();
        return result;
      } catch (error) {
        this.onFailure();
        throw error;
      }
    }

    // Estado fechado - executar normalmente
    try {
      const result = await this.executeWithTimeout(operation);
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  async executeWithTimeout(operation) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Circuit breaker timeout'));
      }, this.monitorTimeout);

      operation()
        .then(result => {
          clearTimeout(timeout);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeout);
          reject(error);
        });
    });
  }

  onSuccess() {
    if (this.state === 'half-open') {
      logger.info('Circuit breaker: Transição half-open -> closed');
      this.state = 'closed';
    }
    
    this.failureCount = 0;
  }

  onFailure() {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'half-open') {
      logger.warn('Circuit breaker: Transição half-open -> open');
      this.state = 'open';
      this.nextAttemptTime = Date.now() + this.resetTimeout;
    } else if (this.failureCount >= this.failureThreshold) {
      logger.warn(Circuit breaker: Transição closed -> open ( falhas));
      this.state = 'open';
      this.nextAttemptTime = Date.now() + this.resetTimeout;
    }
  }

  isOpen() {
    if (this.state === 'open' && Date.now() >= this.nextAttemptTime) {
      logger.info('Circuit breaker: Transição open -> half-open');
      this.state = 'half-open';
      return false;
    }

    return this.state === 'open';
  }

  isHalfOpen() {
    return this.state === 'half-open';
  }

  isClosed() {
    return this.state === 'closed';
  }

  getState() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      failureThreshold: this.failureThreshold,
      lastFailureTime: this.lastFailureTime,
      nextAttemptTime: this.nextAttemptTime,
      timeUntilNextAttempt: this.state === 'open' ? Math.max(0, this.nextAttemptTime - Date.now()) : 0
    };
  }

  reset() {
    this.state = 'closed';
    this.failureCount = 0;
    this.lastFailureTime = 0;
    this.nextAttemptTime = 0;
    
    logger.info('Circuit breaker resetado');
  }
}

module.exports = CircuitBreaker;
