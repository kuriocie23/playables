const puppeteer = require('puppeteer');
const targetUrl = process.argv[2] || 'https://kuriocie23.github.io/playables/repeint/';
const prefix = process.argv[3] || 'rp';
(async () => {
  const b = await puppeteer.launch({ args: ['--no-sandbox'] });
  for (const [n, w, h] of [['p', 540, 960], ['l', 1280, 720]]) {
    const p = await b.newPage();
    await p.setViewport({ width: w, height: h });
    p.on('pageerror', e => console.log(n, 'PAGEERR', e.message));
    p.on('console', m => { if (m.type() == 'error') console.log(n, 'ERR', m.text()); });
    p.on('response', r => { if (r.status() >= 400) console.log(n, 'HTTP', r.status(), r.url()); });
    await p.goto(targetUrl + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 90000 });
    await new Promise(r => setTimeout(r, 3000));
    await p.screenshot({ path: `${prefix}_${n}1.png` });
    await new Promise(r => setTimeout(r, 1000));
    await p.screenshot({ path: `${prefix}_${n}2.png` });
    await p.mouse.click(w / 2, h / 2);
    for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
      await p.keyboard.press(k);
      await new Promise(r => setTimeout(r, 500));
    }
    await p.screenshot({ path: `${prefix}_${n}3.png` });
  }
  await b.close();
})();
