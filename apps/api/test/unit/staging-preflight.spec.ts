const { checkStagingTargets } = require('../../scripts/staging-preflight.cjs');

const env = {
  APP_ENV: 'staging',
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://safeher_stage:abc123@postgres:5432/safeher_stage',
  REDIS_URL: 'redis://:abc123@redis:6379',
  NOTIFICATION_MODE: 'sandbox',
  PAYMENT_PROVIDER_MODE: 'sandbox',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  ADMIN_JWT_ACCESS_SECRET: 'c'.repeat(64),
  DATA_ENCRYPTION_KEY_V1: Buffer.alloc(32, 1).toString('base64'),
  BLIND_INDEX_HMAC_KEY: Buffer.alloc(32, 2).toString('base64'),
};

describe('Compose staging preflight', () => {
  it('accepts dedicated internal services', () => {
    expect(() => checkStagingTargets(env)).not.toThrow();
  });
  it.each([
    { DATABASE_URL: 'postgresql://user:pass@external.example:5432/safeher_stage' },
    { REDIS_URL: 'redis://redis:6379' },
    { JWT_ACCESS_SECRET: 'REPLACE_ME' },
    { NOTIFICATION_MODE: 'live' },
    { APP_ENV: 'production' },
  ])('rejects unsafe targets %p', (override) => {
    expect(() => checkStagingTargets({ ...env, ...override })).toThrow();
  });
});
