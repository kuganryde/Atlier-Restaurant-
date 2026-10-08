const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path');
(async () => {
  const dir = __dirname;
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.goto('file://' + path.join(dir, 'flyer.html'), { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(500);
  const fits = await p.evaluate(() => { const pg = document.querySelector('.page'); return { scroll: pg.scrollHeight, client: pg.clientHeight, over: [...pg.children].map(c => [c.className, Math.round(c.getBoundingClientRect().bottom)]) }; });
  console.log(JSON.stringify(fits));
  await p.pdf({ path: path.join(dir, 'atelier-ochre-system-flyer.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  await b.close();
})();
