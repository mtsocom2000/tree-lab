/**
 * 离线评分：把 index.html import map 里的 unpkg three 请求改由本地 node_modules/three 响应。
 * 只影响 runner/lifecycle 的页面，不改 index.html 的 import map。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = 'https://unpkg.com/three@0.187.0/';

export async function serveLocalThree(page, root) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(PREFIX)) {
      req.continue();
      return;
    }
    const file = join(root, 'node_modules/three', url.slice(PREFIX.length));
    if (!existsSync(file)) {
      req.continue();
      return;
    }
    req.respond({
      status: 200,
      contentType: 'text/javascript; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: readFileSync(file),
    });
  });
}
