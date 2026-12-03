import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs');
const puppeteer = require('puppeteer');

// 诊断：叶片几何中心到最近树皮顶点的距离。
// 这不是“真实连接”判定（枝可能比采样点粗），但能抓出整层叶卡悬空。
const IDS = ['spruce','weeping','twisted_pine','masson_pine','oil_pine','palm','crown_birch','banyan','crown_oak','crown_camphor','bamboo'];
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:4100/index.html?species=spruce', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__treeLab', { timeout: 60000 });

const rows = await page.evaluate((ids) => {
  const A = window.__treeLab.Arche;
  const hash32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const seed = (id) => hash32(`111:${id}:0`);
  return ids.map((id) => {
    const out = {};
    for (const lod of [0, 1]) {
      const t = A.build(id, 0, seed(id), lod);
      const bark = t.bark.attributes.position.array;
      const leaf = (t.leaf || t.willow).attributes.position.array;
      const bStride = Math.max(1, Math.floor(bark.length / 3 / 4000));
      const lStride = Math.max(1, Math.floor(leaf.length / 9 / 1200));
      let n = 0, far15 = 0, far3 = 0, far5 = 0;
      for (let i = 0; i < leaf.length; i += 9 * lStride) {
        const cx = (leaf[i] + leaf[i + 3] + leaf[i + 6]) / 3;
        const cy = (leaf[i + 1] + leaf[i + 4] + leaf[i + 7]) / 3;
        const cz = (leaf[i + 2] + leaf[i + 5] + leaf[i + 8]) / 3;
        let md = Infinity;
        for (let j = 0; j < bark.length; j += 3 * bStride) {
          const dx = bark[j] - cx, dy = bark[j + 1] - cy, dz = bark[j + 2] - cz;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < md) md = d;
        }
        md = Math.sqrt(md); n++;
        if (md > 1.5) far15++;
        if (md > 3) far3++;
        if (md > 5) far5++;
      }
      out[`L${lod}`] = { samples: n, gt1_5: +(far15 / Math.max(1, n)).toFixed(3), gt3: +(far3 / Math.max(1, n)).toFixed(3), gt5: +(far5 / Math.max(1, n)).toFixed(3) };
    }
    return { id, ...out };
  });
}, IDS);

writeFileSync('/tmp/attachment-audit.json', JSON.stringify(rows, null, 2));
console.log(JSON.stringify(rows, null, 2));
await browser.close();
