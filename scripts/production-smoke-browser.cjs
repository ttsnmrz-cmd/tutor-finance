const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    for (const [label, options] of [
      ['desktop', { viewport: { width: 1440, height: 900 } }],
      ['mobile', devices['Pixel 7']],
    ]) {
      const context = await browser.newContext(options);
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.name + ': ' + error.message));
        page.on('console', message => {
          if (message.type() !== 'error') return;
          const source = message.location().url;
          if (!source || source.startsWith('https://profiprofit.com/')) errors.push(message.text());
        });
        try {
          const response = await page.goto('https://profiprofit.com/', { timeout: 30000 });
          assert.equal(response?.status(), 200);
          await page.waitForFunction(() =>
            typeof window.loadIntegratedMaterials === 'function' &&
            typeof window.loginWithGoogle === 'function', null, { timeout: 10000 });
          await page.locator('#landing-page .lp-nav button').filter({ hasText: /Войти|Sign in|Zaloguj/ }).click({ timeout: 10000 });
          await page.locator('#lp-auth-dialog[open] .pp-auth-google').waitFor({ state: 'visible', timeout: 10000 });
        } finally {
          assert.deepEqual(errors.map(text => text.split('?')[0]), [], `${label}: critical browser errors`);
        }
        console.log(`PASS ${label}: startup and Google sign-in dialog`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
