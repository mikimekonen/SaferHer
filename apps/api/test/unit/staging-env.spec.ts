import { validateEnv } from '../../src/common/config/env.schema';

const staging = {
  NODE_ENV: 'production',
  APP_ENV: 'staging',
  APP_BASE_URL: 'https://staging.example.org',
  ALLOWED_ORIGINS: 'https://staging.example.org',
  DATABASE_URL: 'postgresql://test:test@postgres:5432/safeher_stage',
  REDIS_URL: 'redis://:test@redis:6379',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  ADMIN_JWT_ACCESS_SECRET: 'c'.repeat(64),
  DATA_ENCRYPTION_KEY_V1: Buffer.alloc(32, 1).toString('base64'),
  BLIND_INDEX_HMAC_KEY: Buffer.alloc(32, 2).toString('base64'),
  COOKIE_SECURE: 'true',
  ENABLE_SWAGGER: 'false',
  NOTIFICATION_MODE: 'sandbox',
  PAYMENT_PROVIDER_MODE: 'sandbox',
};

describe('staging configuration', () => {
  it('accepts secure staging with simulated providers', () => {
    expect(validateEnv(staging).COOKIE_SECURE).toBe(true);
  });

  it.each([
    { COOKIE_SECURE: 'false' },
    { ENABLE_SWAGGER: 'true' },
    { NOTIFICATION_MODE: 'live' },
    { APP_BASE_URL: 'http://staging.example.org' },
    { ALLOWED_ORIGINS: '*' },
    { NODE_ENV: 'development' },
  ])('rejects unsafe staging configuration %p', (override) => {
    expect(() => validateEnv({ ...staging, ...override })).toThrow();
  });

  it('keeps sandbox notifications disabled for ordinary production', () => {
    expect(() => validateEnv({ ...staging, APP_ENV: 'production' })).toThrow();
  });
});
