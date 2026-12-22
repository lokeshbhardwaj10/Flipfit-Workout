const Redis = require('ioredis');

function createFallback() {
  const store = new Map();
  return {
    get: async (key) => (store.has(key) ? store.get(key) : null),
    set: async (key, value) => {
      store.set(key, value);
      return 'OK';
    },
    setEx: async (key, ttl, value) => {
      store.set(key, value);
      setTimeout(() => store.delete(key), ttl * 1000);
      return 'OK';
    },
    setex: async (key, ttl, value) => {
      store.set(key, value);
      setTimeout(() => store.delete(key), ttl * 1000);
      return 'OK';
    },
    incr: async (key) => {
      const value = Number(store.get(key) || 0) + 1;
      store.set(key, String(value));
      return value;
    },
    del: async (...keys) => {
      let count = 0;
      keys.flat().forEach(k => { if (store.delete(k)) count++; });
      return count;
    },
    keys: async (pattern) => {
      const prefix = pattern.replace('*', '');
      return [...store.keys()].filter(k => k.startsWith(prefix));
    },
    on: () => {},
    connect: async () => {},
    quit: async () => {},
  };
}

let innerClient;
if (!process.env.REDIS_URL || process.env.REDIS_URL === 'DISABLE') {
  console.warn('Redis disabled via REDIS_URL; using in-memory fallback');
  innerClient = createFallback();
} else {
  innerClient = new Redis(process.env.REDIS_URL);

  innerClient.on('connect', () => {
    console.log('Redis client connected');
  });

  innerClient.on('error', (err) => {
    console.error('Redis error:', err);
  });

  // quick ping to detect unreachable Redis and switch to fallback
  innerClient.ping().catch((err) => {
    console.error('Redis ping failed, switching to in-memory fallback:', err);
    try {
      innerClient.disconnect && innerClient.disconnect();
    } catch (e) {}
    innerClient = createFallback();
  });
}

const redisClient = {
  get:     (...args) => innerClient.get(...args),
  set:     (...args) => innerClient.set(...args),
  setEx:   (...args) => innerClient.setex(...args),
  setex:   (...args) => innerClient.setex(...args),
  incr:    (...args) => innerClient.incr(...args),
  del:     (...args) => innerClient.del(...args),
  keys:    (...args) => innerClient.keys(...args),
  on:      (...args) => innerClient.on && innerClient.on(...args),
  connect: (...args) => innerClient.connect && innerClient.connect(...args),
  quit:    (...args) => innerClient.quit && innerClient.quit(...args),
  raw:     () => innerClient,
};

module.exports = redisClient;
