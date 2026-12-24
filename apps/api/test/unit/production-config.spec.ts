import { validateEnv } from '../../src/common/config/env.schema';

const key = Buffer.alloc(32, 1).toString('base64');
const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://localhost/test',
  REDIS_URL: 'redis://localhost:6379',
  ALLOWED_ORIGINS: 'https://example.test',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  ADMIN_JWT_ACCESS_SECRET: 'c'.repeat(64),
  DATA_ENCRYPTION_KEY_V1: key,
  BLIND_INDEX_HMAC_KEY: key,
  COOKIE_SECURE: 'true',
};

describe('production configuration', () => {
  it('rejects sandbox notifications by default', () => {
    expect(() => validateEnv(production)).toThrow('Production notifications cannot use sandbox mode');
  });

  it('allows an explicitly configured SMTP mode', () => {
    expect(validateEnv({ ...production, NOTIFICATION_MODE: 'smtp' }).NOTIFICATION_MODE).toBe('smtp');
  });

  it('keeps sandbox mode available locally', () => {
    expect(validateEnv({ ...production, NODE_ENV: 'development' }).NOTIFICATION_MODE).toBe('sandbox');
  });
});
