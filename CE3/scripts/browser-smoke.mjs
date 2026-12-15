import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:4173';
const out = 'browser-evidence';
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.locator('#landing-get-started').waitFor({ state: 'visible' });
      await page.screenshot({ path: out + '/' + name + '-landing.png' });
      await page.goto(base + '/dashboard.html');
      await page.waitForURL('**/login.html');
      await page.locator('#login-form').waitFor({ state: 'visible' });
      const toggle = page.locator('#login-pw-toggle');
      assert.equal(await toggle.getAttribute('aria-label'), 'Show password');
      await toggle.click();
      await page.waitForFunction(() => document.querySelector('#login-password').type === 'text');
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'Hide password' }).click();
      await page.waitForFunction(() => document.querySelector('#login-password').type === 'password');
      await page.screenshot({ path: out + '/' + name + '-login.png' });
      const bounds = await page.locator('#login-identifier').boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1, name + ' login input fits viewport');
      if (name === 'desktop') {
        await page.locator('#login-identifier').fill('plantester');
        await page.locator('#login-password').fill('test1234');
        await page.locator('#login-submit').click();
        await page.waitForURL('**/dashboard.html', { timeout: 30000 });
        await page.locator('#sidebar-logout').waitFor({ state: 'attached' });
        await page.screenshot({ path: out + '/desktop-dashboard.png' });
      }
      assert.deepEqual(errors, [], name + ' uncaught JavaScript errors');
      console.log(name + ' browser smoke passed');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
