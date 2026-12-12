import { createRequire } from 'node:module';
const requireLocal = createRequire(import.meta.url);

function loadPuppeteer() {
  try { return requireLocal('puppeteer'); } catch {}
  try { return createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs')('puppeteer'); } catch {}
  throw new Error('需要 puppeteer：npm i -D puppeteer（或设置 PUPPETEER_EXECUTABLE_PATH）');
}

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const base = arg('base', 'http://127.0.0.1:4100');
const species = arg('species', 'crown_oak');
const seed = arg('seed', '7');
const counts = arg('counts', '1,8,24').split(',').map(Number);
const lods = arg('lods', '0,1,2').split(',').map(Number);
const merge = arg('merge', '0') === '1';

const puppeteer = loadPuppeteer();
const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await browser.newPage();
await p.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });

const rows = [];
for (const count of counts) {
  for (const lod of lods) {
    const query = new URLSearchParams({
      species,
      seed,
      count: String(count),
      lod: String(lod),
      patch: count <= 1 ? '32' : count <= 8 ? '80' : '110',
      oakskeleton: '1',
      oakform: 'open',
      merge: merge ? '1' : '0',
    });
    const errors = [];
    p.removeAllListeners('pageerror');
    p.removeAllListeners('console');
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await p.goto(`${base}/grove.html?${query}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    try {
      await p.waitForFunction('window.__ready === true', { timeout: 60000 });
      await p.waitForFunction('window.__groveStats', { timeout: 120000 });
      await new Promise((r) => setTimeout(r, 1600));
      const stats = await p.evaluate(() => window.__groveStats());
      const lodCount = stats.lodCounts[lod] || 0;
      const pass = stats.trees === count
        && lodCount === count
        && stats.totalTri > 0
        && stats.leafTri > 0
        && stats.drawCalls > 0
        && errors.filter((e) => !e.includes('404')).length === 0;
      rows.push({ count, lod, pass, ...stats, errors });
    } catch (e) {
      rows.push({ count, lod, pass: false, error: String(e), errors });
    }
  }
}

await browser.close();
console.log(JSON.stringify(rows, null, 2));
process.exitCode = rows.some((r) => !r.pass) ? 1 : 0;
