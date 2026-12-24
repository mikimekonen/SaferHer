if (process.env.SAFEHER_TEST_DATABASE !== '1' || !process.env.DATABASE_URL || !process.env.REDIS_URL) {
  throw new Error('Integration tests require SAFEHER_TEST_DATABASE=1 and isolated DATABASE_URL and REDIS_URL values.');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Integration tests must never run against production.');
}
const database = new URL(process.env.DATABASE_URL);
const redis = new URL(process.env.REDIS_URL);
const loopback = ['localhost', '127.0.0.1'];
if (!loopback.includes(database.hostname) || database.pathname !== '/safeher_test_db' ||
    !loopback.includes(redis.hostname) || !['redis:', 'rediss:'].includes(redis.protocol)) {
  throw new Error('Integration tests require the isolated loopback safeher_test_db and Redis.');
}
module.exports = {
  ...require('./jest.config.js'),
  testRegex: '.*\\.e2e-spec\\.ts$',
  testTimeout: 120000,
  maxWorkers: 1,
};
