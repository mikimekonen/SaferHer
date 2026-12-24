import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const installedChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ||
  (process.platform === 'win32' && existsSync(installedChrome) ? installedChrome : undefined);

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    ...(chromePath
      ? { launchOptions: { executablePath: chromePath } }
      : {}),
  },
  webServer: {
    command: 'npm run ' + (process.env.PLAYWRIGHT_DEV ? 'dev' : 'start') + ' -- --hostname 127.0.0.1 --port 3000',
    url: 'http://127.0.0.1:3000/en',
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
  },
});
