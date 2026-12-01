import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs');
const puppeteer = require('puppeteer');

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();

async function sample() {
  await page.goto('http://127.0.0.1:4100/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('window.__treeLab', { timeout: 30000 });
  await new Promise(r => setTimeout(r, 1200));
  return page.evaluate(() => {
    const out = window.__treeLab.build('spruce', 0);
    const h = (g) => {
      const pos = g.getAttribute('position');
      const idx = g.getIndex();
      const a = Array.from(pos.array.slice(0, 3000));
      const b = idx ? Array.from(idx.array.slice(0, 3000)) : [];
      return [...a, ...b].join(',');
    };
    const tex = window.__treeLab.tex;
    const canvas = tex.barkTex.image;
    const px = canvas.getContext('2d').getImageData(0, 0, 64, 64).data;
    return {
      height: out.height,
      crownRadius: out.crownRadius,
      bark: h(out.bark),
      leaf: h(out.leaf),
      tex: Array.from(px.slice(0, 256)).join(','),
    };
  });
}

const a = await sample();
const b = await sample();
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
console.log(JSON.stringify({
  hA: a.height, hB: b.height,
  barkSame: sha(a.bark) === sha(b.bark), barkA: sha(a.bark), barkB: sha(b.bark),
  leafSame: sha(a.leaf) === sha(b.leaf), leafA: sha(a.leaf), leafB: sha(b.leaf),
  texSame: sha(a.tex) === sha(b.tex), texA: sha(a.tex), texB: sha(b.tex),
}, null, 2));
await browser.close();
