import Redis from 'ioredis';

export interface RedisStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  setNX(key: string, value: string, ttlMs: number): Promise<boolean>;
  del(key: string): Promise<void>;
  close(): Promise<void>;
}

class MemoryRedisStore implements RedisStore {
  private map = new Map<string, { value: string; expiresAt: number | null }>();

  private isExpired(entry: { value: string; expiresAt: number | null }): boolean {
    return entry.expiresAt !== null && Date.now() >= entry.expiresAt;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (this.isExpired(entry)) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.map.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async setNX(key: string, value: string, ttlMs: number): Promise<boolean> {
    const existing = this.map.get(key);
    if (existing && !this.isExpired(existing)) {
      return false;
    }
    this.map.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return true;
  }

  async del(key: string): Promise<void> {
    this.map.delete(key);
  }

  async close(): Promise<void> {
    this.map.clear();
  }
}

class IoRedisStore implements RedisStore {
  private client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
    });
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, 'EX', ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  async setNX(key: string, value: string, ttlMs: number): Promise<boolean> {
    const res = await this.client.set(key, value, 'PX', ttlMs, 'NX');
    return res === 'OK';
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

export function createRedisStore(): RedisStore {
  const url = process.env.REDIS_URL?.trim();
  if (url) {
    console.log('[Redis] Connecting to Upstash/Redis via REDIS_URL');
    return new IoRedisStore(url);
  }
  console.log('[Redis] REDIS_URL not set; using atomic in-memory Redis store');
  return new MemoryRedisStore();
}
