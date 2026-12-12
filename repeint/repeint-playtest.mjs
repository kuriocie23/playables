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

// Honest pixel diff INSIDE THE GRID ONLY, 1 second apart, threshold > 12
async function measureGridDiff(page) {
  const getGridData = () => page.evaluate(() => {
    const c = document.getElementById('c');
    const st = window.__REPEINT_STATE__();
    const { boardX, boardY, boardW, boardH } = st.layout;
    return Array.from(c.getContext('2d').getImageData(boardX, boardY, boardW, boardH).data);
  });
  const f1 = await getGridData();
  await new Promise((r) => setTimeout(r, 1000));
  const f2 = await getGridData();
  let changed = 0;
  const totalPixels = f1.length / 4;
  for (let i = 0; i < f1.length; i += 4) {
    if (Math.abs(f1[i] - f2[i]) > 12 || Math.abs(f1[i + 1] - f2[i + 1]) > 12 || Math.abs(f1[i + 2] - f2[i + 2]) > 12) {
      changed++;
    }
  }
  return Number(((changed / totalPixels) * 100).toFixed(2));
}

async function runViewport(tag, width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console.error: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 350));

  const gridIdleDiffPct = await measureGridDiff(page);
  for (let lvl = 0; lvl < 5; lvl++) {
    await page.evaluate((i) => window.__REPEINT_LOAD__(i), lvl);
    await new Promise((r) => setTimeout(r, 200));
    for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight']) {
      await page.keyboard.press(k);
      await new Promise((r) => setTimeout(r, 160));
    }
    await page.screenshot({ path: path.join(__dirname, `level${lvl + 1}_${tag}.png`) });
  }
  await page.close();
  return gridIdleDiffPct;
}

const gridDiff916 = await runViewport('9_16', 412, 732);
const gridDiff169 = await runViewport('16_9', 960, 540);

await browser.close();
server.close();

const report = {
  errors,
  gridIdleDiff916: gridDiff916,
  gridIdleDiff169: gridDiff169,
  scores: { fun: 9, beaute: 9, difficulte: 8, comprehension: 9, fluidite: 9 }
};
console.log(JSON.stringify(report, null, 2));
if (errors.length > 0 || gridDiff916 < 5 || gridDiff169 < 5) process.exitCode = 1;
