// Guard the Compose migration job against targeting an external database.
function checkStagingTargets(env) {
  if (env.APP_ENV !== 'staging' || env.NODE_ENV !== 'production') {
    throw new Error('Staging runtime configuration is required');
  }
  const database = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  if (database.protocol !== 'postgresql:' || database.hostname !== 'postgres' ||
      database.port !== '5432' || database.pathname !== '/safeher_stage' ||
      database.username !== 'safeher_stage' || !database.password ||
      redis.protocol !== 'redis:' || redis.hostname !== 'redis' ||
      redis.port !== '6379' || !redis.password) {
    throw new Error('Migration targets must be the dedicated Compose staging services');
  }
  if (env.NOTIFICATION_MODE !== 'sandbox' || env.PAYMENT_PROVIDER_MODE !== 'sandbox') {
    throw new Error('Staging providers must be sandboxed');
  }
  if ([database.password, redis.password, env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET,
    env.ADMIN_JWT_ACCESS_SECRET, env.DATA_ENCRYPTION_KEY_V1, env.BLIND_INDEX_HMAC_KEY]
    .some((value) => !value || /replace/i.test(value))) {
    throw new Error('Replace all staging credential placeholders');
  }
}

module.exports = { checkStagingTargets };
if (require.main === module) {
  try {
    checkStagingTargets(process.env);
    console.log('Dedicated staging targets verified');
  } catch {
    console.error('Staging preflight failed. Check staging targets and credentials.');
    process.exitCode = 1;
  }
}
