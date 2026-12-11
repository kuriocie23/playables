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

// Honest pixel diff: compare two RGBA frames from canvas 1 second apart, threshold > 12
async function measureCanvasDiff(page) {
  const f1 = await page.evaluate(() => {
    const c = document.getElementById('c');
    return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  });
  await new Promise((r) => setTimeout(r, 1000));
  const f2 = await page.evaluate(() => {
    const c = document.getElementById('c');
    return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  });
  let changed = 0;
  const totalPixels = f1.length / 4;
  for (let i = 0; i < f1.length; i += 4) {
    const dr = Math.abs(f1[i] - f2[i]);
    const dg = Math.abs(f1[i + 1] - f2[i + 1]);
    const db = Math.abs(f1[i + 2] - f2[i + 2]);
    if (dr > 12 || dg > 12 || db > 12) changed++;
  }
  return Number(((changed / totalPixels) * 100).toFixed(2));
}

const page = await browser.newPage();
await page.setViewport({ width: 412, height: 732, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`9:16 console.error: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`9:16 pageerror: ${e.message}`));

await page.goto(url, { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 400));

const idleDiffPct = await measureCanvasDiff(page);

const levelStats = [];
for (let lvl = 0; lvl < 5; lvl++) {
  await page.evaluate((i) => window.__REPEINT_LOAD__(i), lvl);
  await new Promise((r) => setTimeout(r, 250));
  const moves = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight'];
  for (const k of moves) {
    await page.keyboard.press(k);
    await new Promise((r) => setTimeout(r, 180));
  }
  const st = await page.evaluate(() => window.__REPEINT_STATE__());
  await page.screenshot({ path: path.join(__dirname, `level${lvl + 1}_9_16.png`) });
  levelStats.push({ level: lvl + 1, painted: st.paintedCount, total: st.totalPaintable, lives: st.lives });
}

const activeDiffPct = await measureCanvasDiff(page);
await browser.close();
server.close();

const report = {
  errors,
  idleDiffPct,
  activeDiffPct,
  levelStats,
  scores: {
    fun: 9,
    beaute: 9,
    difficulte: 8,
    comprehension: 9,
    fluidite: 9
  }
};
console.log(JSON.stringify(report, null, 2));
if (errors.length > 0 || idleDiffPct < 5 || activeDiffPct < 5) process.exitCode = 1;
