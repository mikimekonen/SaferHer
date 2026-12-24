// Create missing local environment files without replacing existing configuration.
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');

for (const [template, target, api] of [
  ['.env.example', '.env', false],
  ['apps/api/.env.example', 'apps/api/.env', true],
  ['apps/web/.env.example', 'apps/web/.env.local', false],
]) {
  if (fs.existsSync(target)) {
    console.log('Kept existing ' + target);
    continue;
  }
  let content = fs.readFileSync(template, 'utf8');
  if (api) {
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'ADMIN_JWT_ACCESS_SECRET']) {
      content = content.replace(new RegExp('^' + key + '=.*$', 'm'), key + '=' + randomBytes(48).toString('hex'));
    }
    for (const key of ['DATA_ENCRYPTION_KEY_V1', 'BLIND_INDEX_HMAC_KEY']) {
      content = content.replace(new RegExp('^' + key + '=.*$', 'm'), key + '=' + randomBytes(32).toString('base64'));
    }
  }
  fs.writeFileSync(target, content, { flag: 'wx', mode: 0o600 });
  console.log('Created ' + target);
}
