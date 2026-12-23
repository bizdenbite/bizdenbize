import { defineConfig } from '@playwright/test';
import { BASE, PORT } from './lib/visit.mjs';

const ci = !!process.env.CI;

export default defineConfig({
  testMatch: '*.spec.mjs',
  fullyParallel: true,
  workers: ci ? 4 : 8,
  retries: ci ? 1 : 0,
  timeout: ci ? 150000 : 45000, // the computers of GitHub are slower
  expect: { timeout: ci ? 20000 : 10000 }, // a busy computer needs more than the usual 5 seconds
  reporter: ci ? [['dot'], ['github'], ['html', { open: 'never' }]] : [['./lib/short-reporter.mjs']],
  use: {
    launchOptions: {
      args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'], // no way out to the internet
      executablePath: process.env.CHROME_PATH || undefined, // Claude Code in the cloud brings its own Chrome: no download there
    },
  },
  webServer: { command: `node lib/server.mjs .. ${PORT}`, url: `${BASE}/index.html`, reuseExistingServer: false },
});
