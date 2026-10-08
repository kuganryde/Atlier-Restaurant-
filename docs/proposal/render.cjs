const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path');
(async () => {
  const dir = __dirname;
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.goto('file://' + path.join(dir, 'proposal.html'), { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(500);
  const fits = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg) => {
    const foot = pg.querySelector('.foot').getBoundingClientRect().top;
    const last = [...pg.children].filter((c) => !c.classList.contains('foot')).pop().getBoundingClientRect().bottom;
    return { pageH: pg.clientHeight, scroll: pg.scrollHeight, contentBottom: Math.round(last), footTop: Math.round(foot) };
  }));
  console.log(JSON.stringify(fits));
  await p.pdf({ path: path.join(dir, 'atelier-ochre-pricing-and-proposal.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  await b.close();
})();
