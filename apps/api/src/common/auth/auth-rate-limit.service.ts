import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { ERROR_CODES } from '@safeher/shared';
import { AppEnv } from '../config/env.schema';

interface MemoryBucket {
  count: number;
  expiresAtMs: number;
}

const WINDOW_SECONDS = 15 * 60; // 15 minutes
const MAX_FAILURES_PER_IDENTIFIER = 5;
const MAX_FAILURES_PER_IP_PREFIX = 20;

@Injectable()
export class AuthRateLimitService implements OnModuleDestroy {
  private readonly logger = new Logger(AuthRateLimitService.name);
  private readonly redis: Redis | null;
  private readonly memoryFallback = new Map<string, MemoryBucket>();

  constructor(private readonly configService: ConfigService<AppEnv, true>) {
    const redisUrl = this.configService.get('REDIS_URL', { infer: true });
    if (this.configService.get('NODE_ENV', { infer: true }) === 'test' && redisUrl.startsWith('memory://')) {
      this.redis = null;
    } else {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      this.redis.on('error', (err) => {
        this.logger.warn(`Redis rate limiter connection issue: ${err.message}`);
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      this.redis.disconnect();
    }
  }

  async assertNotLocked(identifierBlindIndex: string, ipPrefix: string | null): Promise<void> {
    const idCount = await this.getCount(`auth:fail:id:${identifierBlindIndex}`);
    if (idCount >= MAX_FAILURES_PER_IDENTIFIER) {
      this.throwLocked();
    }
    if (ipPrefix) {
      const ipCount = await this.getCount(`auth:fail:ip:${ipPrefix}`);
      if (ipCount >= MAX_FAILURES_PER_IP_PREFIX) {
        this.throwLocked();
      }
    }
  }

  async recordFailure(identifierBlindIndex: string, ipPrefix: string | null): Promise<void> {
    await this.increment(`auth:fail:id:${identifierBlindIndex}`, WINDOW_SECONDS);
    if (ipPrefix) {
      await this.increment(`auth:fail:ip:${ipPrefix}`, WINDOW_SECONDS);
    }
  }

  async clearIdentifierFailures(identifierBlindIndex: string): Promise<void> {
    const key = `auth:fail:id:${identifierBlindIndex}`;
    this.memoryFallback.delete(key);
    if (!this.redis) {
      return;
    }
    try {
      await this.ensureConnected();
      await this.redis.del(key);
    } catch {
      // Fallback already cleared
    }
  }

  /**
   * Generic fixed-window quota check (e.g. preventing cross-account contact-invite harassment).
   */
  async assertWithinQuota(
    bucketKey: string,
    maxCount: number,
    ttlSeconds: number,
    message = 'Rate limit exceeded. Please try again later.',
  ): Promise<void> {
    const current = await this.getCount(bucketKey);
    if (current >= maxCount) {
      throw new HttpException(
        {
          code: ERROR_CODES.RATE_LIMITED,
          message,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.increment(bucketKey, ttlSeconds);
  }

  private async ensureConnected(): Promise<void> {
    if (this.redis && this.redis.status === 'wait') {
      await this.redis.connect();
    }
  }

  private async getCount(key: string): Promise<number> {
    if (this.redis) {
      try {
        await this.ensureConnected();
        const raw = await this.redis.get(key);
        return raw ? Number(raw) : 0;
      } catch {
        // Degrade safely to bounded in-memory tracking if Redis momentarily drops
      }
    }

    const bucket = this.memoryFallback.get(key);
    if (!bucket || bucket.expiresAtMs <= Date.now()) {
      this.memoryFallback.delete(key);
      return 0;
    }
    return bucket.count;
  }

  private async increment(key: string, ttlSeconds: number): Promise<void> {
    if (this.redis) {
      try {
        await this.ensureConnected();
        const next = await this.redis.incr(key);
        if (next === 1) {
          await this.redis.expire(key, ttlSeconds);
        }
        return;
      } catch {
        // Fallback below
      }
    }

    const now = Date.now();
    const existing = this.memoryFallback.get(key);
    if (!existing || existing.expiresAtMs <= now) {
      this.memoryFallback.set(key, { count: 1, expiresAtMs: now + ttlSeconds * 1000 });
    } else {
      existing.count += 1;
    }
  }

  private throwLocked(): never {
    throw new HttpException(
      {
        code: ERROR_CODES.RATE_LIMITED,
        message: 'Too many failed authentication attempts. Please wait 15 minutes and try again.',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
