// Local visual check: node tools/shoot.mjs <baseURL> <outDir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:41751/';
const out = process.argv[3] ?? '/dev/shm/sp-shots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const errors = [];
for (const [w, h] of [
  [1440, 900],
  [1024, 768],
  [390, 844],
]) {
  for (const theme of ['dark', 'light']) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: 1,
      hasTouch: w < 500,
      isMobile: w < 500,
    });
    await ctx.addInitScript((t) => localStorage.setItem('space-planner:theme', t), theme);
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && errors.push(`${w}/${theme}: ${m.text()}`));
    page.on('pageerror', (e) => errors.push(`${w}/${theme}: ${e.message}`));
    await page.goto(base);
    await page.waitForTimeout(900);
    const tag = `${w}-${theme}`;
    await page.screenshot({ path: `${out}/${tag}-2d.png` });
    await page.evaluate(() => window.__planner.setMode('3d'));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${tag}-3d.png` });
    if (w < 500) {
      await page.evaluate(() => window.__planner.setMode('2d'));
      await page.click('#dock-lib');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${tag}-lib.png` });
      await page.click('#dock-insp');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${tag}-insp.png` });
    }
    await ctx.close();
  }
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'NO CONSOLE ERRORS');
