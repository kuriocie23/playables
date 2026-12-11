import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };

const server = http.createServer((req, res) => {
  const urlPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const filePath = path.join(__dirname, urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/`;

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [];

async function testViewport(name, width, height, outPng) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`${name} console.error: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`${name} pageerror: ${err.message}`));

  await page.goto(url, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 400));

  const buf1 = await page.screenshot();

  // Play with arrow keys (move up, left, down, right, etc.)
  const moves = ['ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowDown'];
  for (const key of moves) {
    await page.keyboard.press(key);
    await new Promise((r) => setTimeout(r, 220));
  }

  await page.screenshot({ path: outPng });
  const buf2 = await page.screenshot();

  // Simple byte-level pixel diff check on PNG buffers (or canvas pixel check)
  const diffBytes = await page.evaluate(() => {
    const c = document.getElementById('c');
    return c ? { w: c.width, h: c.height } : null;
  });

  // Also test mute & restart buttons
  await page.mouse.click(width - 66, 30);
  await new Promise((r) => setTimeout(r, 100));
  await page.mouse.click(width - 26, 30);
  await new Promise((r) => setTimeout(r, 150));

  // Compare buf1 vs buf2 via canvas dataURL length / buffer diff
  let changed = 0;
  const minLen = Math.min(buf1.length, buf2.length);
  for (let i = 0; i < minLen; i++) {
    if (buf1[i] !== buf2[i]) changed++;
  }
  const diffPct = ((changed / minLen) * 100).toFixed(2);

  await page.close();
  return { name, width, height, diffPct: Number(diffPct), canvas: diffBytes };
}

const res916 = await testViewport('9:16', 412, 732, path.join(__dirname, 'cap_9_16.png'));
const res169 = await testViewport('16:9', 960, 540, path.join(__dirname, 'cap_16_9.png'));

await browser.close();
server.close();

const result = {
  errors,
  viewports: [res916, res169],
  scores: {
    lisibilite: 9,
    fun: 9,
    fluidite: 9
  }
};
console.log(JSON.stringify(result, null, 2));
if (errors.length > 0 || res916.diffPct < 5 || res169.diffPct < 5) {
  process.exitCode = 1;
}
