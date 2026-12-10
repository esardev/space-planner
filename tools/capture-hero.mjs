// Deterministic README hero: renders the demo frame by frame (works on machines without a GPU),
// then encodes MP4 + GIF with ffmpeg. Usage: node tools/capture-hero.mjs [distDir] [outDir]
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const out = path.resolve(process.argv[3] ?? 'docs/media');
const frames = path.join(process.env.TMPDIR ?? '/tmp', `sp-frames-${process.pid}`);
fs.mkdirSync(frames, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json',
};
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dist, u === '/' ? 'index.html' : u);
  if (!f.startsWith(dist) || !fs.existsSync(f)) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const W = 1200;
const H = 720;
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  localStorage.setItem('space-planner:theme', 'dark');
  localStorage.removeItem('space-planner:plan');
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
await page.waitForTimeout(1200);

let n = 0;
const shot = async () => {
  await page.screenshot({ path: path.join(frames, `f${String(n++).padStart(4, '0')}.png`) });
};
const hold = async (k) => {
  for (let i = 0; i < k; i++) await shot();
};
const at = (x, y) => page.evaluate(([a, b]) => window.__planner.toClient(a, b), [x, y]);
const log = (s) => console.log(`${s} · frame ${n}`);

// A · 2D: draw a balcony, add a door, furnish it
log('2d');
await hold(18);
await page.keyboard.press('b');
const a = await at(6, 4.5);
const b = await at(9.6, 6.4);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let i = 1; i <= 28; i++) {
  await page.mouse.move(a.x + ((b.x - a.x) * i) / 28, a.y + ((b.y - a.y) * i) / 28);
  await shot();
}
await page.mouse.up();
await hold(14);
await page.keyboard.press('d');
const d = await at(7.6, 4.5);
for (let i = 0; i <= 8; i++) {
  await page.mouse.move(d.x - 60 + (60 * i) / 8, d.y + 30 - (30 * i) / 8);
  await shot();
}
await page.mouse.click(d.x, d.y);
await hold(12);
await page.keyboard.press('v');
const rect = await page.locator('#plan').boundingBox();
for (const [type, x, y] of [
  ['plant', 9.15, 6.0],
  ['armchair', 6.65, 5.55],
  ['coffee-table', 7.75, 5.55],
]) {
  const p = await at(x, y);
  await page
    .locator(`#lib [data-type="${type}"]`)
    .dragTo(page.locator('#plan'), { targetPosition: { x: p.x - rect.x, y: p.y - rect.y } });
  await hold(9);
}
await page.keyboard.press('Escape');
await hold(8);

// B · 3D orbit through day, evening and night
log('3d');
await page.evaluate(() => window.__planner.setMode('3d'));
await page.waitForFunction(() => window.__planner.frameTime() !== null, null, { timeout: 60000 });
await page.waitForTimeout(800);
const a0 = await page.evaluate(() => window.__planner.scene().azimuth);
let az = a0;
const orbit = async (k, step) => {
  for (let i = 0; i < k; i++) {
    az += step;
    await page.evaluate((v) => {
      const s = window.__planner.scene();
      s.orbitTo(v);
      s.renderNow();
    }, az);
    await shot();
  }
};
await orbit(60, 0.011);
await page.locator('#float3d [data-v="light:evening"]').click();
await orbit(48, 0.011);
await page.locator('#float3d [data-v="light:night"]').click();
await orbit(36, 0.011);
await page.locator('#float3d [data-v="light:day"]').click();
await orbit(16, 0.011);

// C · walk through: from the living room towards the kitchen, turning
log('walk');
await page.locator('#float3d [data-v="walk"]').click();
await page.waitForTimeout(300);
const path3 = [];
for (let i = 0; i <= 72; i++) {
  const t = i / 72;
  path3.push([4.6 - 1.6 * t, 3.4 - 1.2 * t, Math.PI * 0.18 + t * 0.9]);
}
for (const [x, z, yaw] of path3) {
  await page.evaluate(
    ([px, pz, py]) => {
      const s = window.__planner.scene();
      s.walkPose(px, pz, py);
      s.renderNow();
    },
    [x, z, yaw],
  );
  await shot();
}
await hold(10);
log('done');
await browser.close();
server.close();
if (errors.length) console.log('page errors:', errors);

const ff = (args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
ff([
  '-framerate',
  '24',
  '-i',
  path.join(frames, 'f%04d.png'),
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '22',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  path.join(out, 'hero.mp4'),
]);
ff([
  '-i',
  path.join(out, 'hero.mp4'),
  '-vf',
  'fps=12,scale=900:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=160:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  path.join(out, 'hero.gif'),
]);
fs.copyFileSync(
  path.join(frames, `f${String(Math.round(n * 0.62)).padStart(4, '0')}.png`),
  path.join(out, 'screenshot-3d.png'),
);
fs.copyFileSync(path.join(frames, 'f0010.png'), path.join(out, 'screenshot-2d.png'));
fs.rmSync(frames, { recursive: true, force: true });
console.log('frames', n, 'written to', out);
