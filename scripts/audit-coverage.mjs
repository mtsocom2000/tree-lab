import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs');
const puppeteer = require('puppeteer');

// LOD 覆盖率诊断：把叶几何正交投影到 front/side/top，栅格化后算覆盖面积。
// 只看叶，不看树皮；不含 alpha 孔洞，因此是相对指标，不是最终像素验收。
const IDS = ['spruce','weeping','twisted_pine','masson_pine','oil_pine','palm','crown_birch','banyan','crown_oak','crown_camphor','bamboo'];
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:4100/index.html?species=spruce', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__treeLab', { timeout: 60000 });

const rows = await page.evaluate((ids) => {
  const A = window.__treeLab.Arche;
  const hash32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function coverage(geos, H, R, S = 96) {
    const arrs = geos.filter((g) => g && g.attributes.position.count).map((g) => g.attributes.position.array);
    if (!arrs.length) return 0;
    const views = [[0, 1], [2, 1], [0, 2]];
    let sum = 0;
    for (const [ui, vi] of views) {
      const g = new Uint8Array(S * S);
      for (const a of arrs) for (let i = 0; i < a.length; i += 9) {
        const pts = [];
        for (let k = 0; k < 3; k++) {
          pts.push([
            ((a[i + k * 3 + ui] + R) / (2 * R)) * (S - 1),
            (a[i + k * 3 + vi] / H) * (S - 1),
          ]);
        }
        const minx = Math.max(0, Math.floor(Math.min(pts[0][0], pts[1][0], pts[2][0])));
        const maxx = Math.min(S - 1, Math.ceil(Math.max(pts[0][0], pts[1][0], pts[2][0])));
        const miny = Math.max(0, Math.floor(Math.min(pts[0][1], pts[1][1], pts[2][1])));
        const maxy = Math.min(S - 1, Math.ceil(Math.max(pts[0][1], pts[1][1], pts[2][1])));
        const den = (pts[1][1] - pts[2][1]) * (pts[0][0] - pts[2][0]) + (pts[2][0] - pts[1][0]) * (pts[0][1] - pts[2][1]);
        if (Math.abs(den) < 1e-9) continue;
        for (let yy = miny; yy <= maxy; yy++) for (let xx = minx; xx <= maxx; xx++) {
          const x = xx + 0.5, y = yy + 0.5;
          const l0 = ((pts[1][1] - pts[2][1]) * (x - pts[2][0]) + (pts[2][0] - pts[1][0]) * (y - pts[2][1])) / den;
          const l1 = ((pts[2][1] - pts[0][1]) * (x - pts[2][0]) + (pts[0][0] - pts[2][0]) * (y - pts[2][1])) / den;
          const l2 = 1 - l0 - l1;
          if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) g[yy * S + xx] = 1;
        }
      }
      let n = 0;
      for (const v of g) n += v;
      sum += n / (S * S);
    }
    return sum / 3;
  }
  return ids.map((id) => {
    const seed = hash32(`111:${id}:0`);
    const outs = [0, 1, 2].map((lod) => A.build(id, 0, seed, lod));
    const H = outs[0].height;
    const R = outs[0].crownRadius * 1.05;
    const cov = outs.map((t) => coverage(
      [t.leaf, t.willow].filter(Boolean),
      H, R,
    ));
    return {
      id,
      c0: +cov[0].toFixed(3), c1: +cov[1].toFixed(3), c2: +cov[2].toFixed(3),
      r1: +(cov[1] / Math.max(1e-6, cov[0])).toFixed(2),
      r2: +(cov[2] / Math.max(1e-6, cov[0])).toFixed(2),
    };
  });
}, IDS);

writeFileSync('/tmp/coverage-audit.json', JSON.stringify(rows, null, 2));
console.log(JSON.stringify(rows, null, 2));
await browser.close();
