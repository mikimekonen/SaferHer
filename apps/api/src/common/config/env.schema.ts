import { z } from 'zod';

const base64Key32 = z
  .string()
  .min(40, 'Key must be a base64-encoded 32-byte key')
  .refine((val) => Buffer.from(val, 'base64').length === 32, {
    message: 'Decoded key must be exactly 32 bytes (256 bits)',
  });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  POLICY_VERSION: z.string().min(1).default('2026-12-v1'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  ALLOWED_ORIGINS: z.string().min(1, 'ALLOWED_ORIGINS is required'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ADMIN_JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'ADMIN_JWT_ACCESS_SECRET must be at least 32 characters'),

  DATA_ENCRYPTION_KEY_V1: base64Key32,
  DATA_ENCRYPTION_KEY_V2: base64Key32.optional(),
  CURRENT_ENCRYPTION_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  BLIND_INDEX_HMAC_KEY: base64Key32,

  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((val) => val === 'true'),
  COOKIE_DOMAIN: z.string().optional(),

  NOTIFICATION_MODE: z.enum(['sandbox', 'smtp', 'live']).default('sandbox'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_FROM: z.string().default('no-reply@safeher.local'),

  PAYMENT_PROVIDER_MODE: z.enum(['sandbox']).default('sandbox'),
  LOCATION_RETENTION_DEFAULT_HOURS: z.coerce.number().int().min(1).max(72).default(24),
  ENABLE_SWAGGER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((val) => val === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  if (parsed.data.APP_ENV === 'staging') {
    const env = parsed.data;
    const origins = env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim());
    if (env.NODE_ENV !== 'production' || !env.COOKIE_SECURE || env.ENABLE_SWAGGER ||
        env.NOTIFICATION_MODE !== 'sandbox' || env.PAYMENT_PROVIDER_MODE !== 'sandbox' ||
        !env.APP_BASE_URL.startsWith('https://') || origins.some((origin) => !origin.startsWith('https://') || origin.includes('*'))) {
      throw new Error('Staging requires production runtime, secure cookies, HTTPS origins, disabled Swagger and sandbox providers');
    }
    if (origins.length !== 1 || origins[0] !== new URL(env.APP_BASE_URL).origin) {
      throw new Error('Staging ALLOWED_ORIGINS must match APP_BASE_URL origin');
    }
  }

  if (parsed.data.NODE_ENV === 'production') {
    if (parsed.data.JWT_ACCESS_SECRET.length < 64) {
      throw new Error('Production JWT_ACCESS_SECRET must be at least 64 characters');
    }
    if (parsed.data.ADMIN_JWT_ACCESS_SECRET === parsed.data.JWT_ACCESS_SECRET) {
      throw new Error('ADMIN_JWT_ACCESS_SECRET must differ from JWT_ACCESS_SECRET');
    }
    if (!parsed.data.COOKIE_SECURE) {
      throw new Error('Production COOKIE_SECURE must be true');
    }
    if (parsed.data.NOTIFICATION_MODE === 'sandbox' && parsed.data.APP_ENV !== 'staging') {
      throw new Error('Production notifications cannot use sandbox mode');
    }
  }

  return parsed.data;
}
