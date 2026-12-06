export function createRateLimiter({ limit, windowMs, now = Date.now } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new TypeError('Rate limit must be a positive whole number.');
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new TypeError('Rate-limit window must be a positive whole number of milliseconds.');
  }

  const clients = new Map();
  return {
    allow(key) {
      if (typeof key !== 'string' || key === '') {
        throw new TypeError('A rate-limit key is required.');
      }

      const currentTime = now();
      for (const [clientKey, entry] of clients) {
        if (currentTime - entry.startedAt >= windowMs) clients.delete(clientKey);
      }

      const entry = clients.get(key);
      if (!entry || currentTime - entry.startedAt >= windowMs) {
        clients.set(key, { startedAt: currentTime, attempts: 1 });
        return true;
      }
      if (entry.attempts >= limit) return false;
      entry.attempts += 1;
      return true;
    }
  };
}
