if (process.env.SAFEHER_TEST_DATABASE !== '1' || !process.env.DATABASE_URL || !process.env.REDIS_URL) {
  throw new Error('Integration tests require SAFEHER_TEST_DATABASE=1 and isolated DATABASE_URL and REDIS_URL values.');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Integration tests must never run against production.');
}
module.exports = {
  ...require('./jest.config.js'),
  testRegex: '.*\\.e2e-spec\\.ts$',
  testTimeout: 120000,
  maxWorkers: 1,
};
