import { createRequire } from 'node:module';
const requireLocal = createRequire(import.meta.url);

function loadPuppeteer() {
  try { return requireLocal('puppeteer'); } catch {}
  // 兼容：复用同级 diorama 已安装的 puppeteer，避免重复下载 Chromium
  try { return createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs')('puppeteer'); } catch {}
  throw new Error('需要 puppeteer：npm i -D puppeteer（或设置 PUPPETEER_EXECUTABLE_PATH）');
}

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const page = arg('page', 'index.html');
const out = arg('out', 'shot.png');
const w = Number(arg('w', 1600));
const h = Number(arg('h', 1000));
const wait = Number(arg('wait', 1500));
const query = arg('query', '');
const base = arg('base', 'http://127.0.0.1:4100');

const puppeteer = loadPuppeteer();
const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await browser.newPage();
await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await p.goto(`${base}/${page}${query ? `?${query}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await new Promise((r) => setTimeout(r, wait));
await p.screenshot({ path: out });
console.log(JSON.stringify({ out, errors }));
await browser.close();
