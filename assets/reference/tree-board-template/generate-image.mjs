#!/usr/bin/env node
/**
 * 四视建模参考板生图器（固定 Google AI Studio / gemini-nano-banana-3 / 16:9 / 2K）。
 *
 * 前置：同目录已由 build-prompt.mjs 生成 <slug>-prompt.txt。
 * 用法:
 *   node generate-image.mjs <slug> [--force] [--dry-run]
 *
 * 每次调用只发出 1 次生图请求，不自动重试、不生成候选批次。
 * 输出: ../trees/<slug>/<slug>-4view.jpg 与 <slug>-generation.json
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const CONFIG_PATH = resolve(HERE, 'generation-config.json');
export const TREES_DIR = resolve(HERE, '..', 'trees');
export const CONFIG = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function imageDimensions(buf, mime) {
  if (mime === 'image/png') {
    if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (mime === 'image/jpeg') {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      let marker = buf[i + 1];
      while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) break;
      if (sof.has(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

function resolveApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) return process.env.GEMINI_API_KEY.trim();
  if (process.platform === 'win32') {
    const ps = [
      "$k=[Environment]::GetEnvironmentVariable('GEMINI_API_KEY','Machine');",
      "if(-not $k){$k=[Environment]::GetEnvironmentVariable('GEMINI_API_KEY','User')};",
      'if($k){[Console]::Out.Write($k)}',
    ].join(' ');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout && r.stdout.trim()) return r.stdout.trim();
  }
  return '';
}

function estimateCost(usage) {
  const prices = CONFIG.listedPriceReferenceUsd;
  const promptTokens = usage?.promptTokenCount ?? 0;
  const thoughtTokens = usage?.thoughtsTokenCount ?? 0;
  const imageTokens = usage?.candidatesTokensDetails?.find((d) => d.modality === 'IMAGE')?.tokenCount
    ?? usage?.candidatesTokenCount ?? 0;
  const out = {
    input_text: +(promptTokens * prices.input_per_1m_tokens / 1e6).toFixed(7),
    thinking_output: +(thoughtTokens * prices.text_thinking_output_per_1m_tokens / 1e6).toFixed(7),
    image_output: +(imageTokens * prices.image_output_per_1m_tokens / 1e6).toFixed(7),
  };
  out.total = +(out.input_text + out.thinking_output + out.image_output).toFixed(7);
  out.note = 'Google API 未返回美元 usage.cost；按 usageMetadata 与官方 standard 单价估算，实际账单以 Google 为准。';
  return out;
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function main() {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const positional = argv.filter((a) => !a.startsWith('--'));
  if (flags.has('--help') || flags.has('-h') || !positional[0]) {
    console.error('用法: node generate-image.mjs <slug> [--force] [--dry-run]');
    process.exit(positional[0] || flags.has('--help') || flags.has('-h') ? 0 : 1);
  }
  const slug = positional[0];
  if (!SLUG_RE.test(slug)) fail(`slug 非法: ${slug}（只允许小写字母/数字/连字符）`);

  const speciesDir = join(TREES_DIR, slug);
  const promptPath = join(speciesDir, `${slug}-prompt.txt`);
  if (!existsSync(promptPath)) {
    fail(`找不到提示词: ${promptPath}\n请先运行: node build-prompt.mjs <species.json>`);
  }
  const prompt = readFileSync(promptPath, 'utf8').trim();
  if (!prompt) fail(`提示词为空: ${promptPath}`);

  const existing = ['.jpg', '.png', '.webp']
    .map((ext) => join(speciesDir, `${slug}-4view${ext}`))
    .filter(existsSync);
  if (flags.has('--dry-run')) {
    console.log(JSON.stringify({
      dryRun: true, slug, promptPath, promptChars: prompt.length, existing,
      model: CONFIG.model, request: CONFIG.request, transport: 'curl --http1.1',
      expectedOutput: CONFIG.expectedOutput, apiCalled: false,
    }, null, 2));
    return;
  }
  if (existing.length && !flags.has('--force')) {
    fail(`已存在参考图，拒绝覆盖:\n- ${existing.join('\n- ')}\n如确认要重新生成一张，请先归档旧图或加 --force。`);
  }

  const apiKey = resolveApiKey();
  if (!apiKey) fail('缺少 GEMINI_API_KEY（当前进程环境变量及 Windows Machine/User 环境变量均未找到）');

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: CONFIG.request.responseModalities,
      imageConfig: {
        aspectRatio: CONFIG.request.aspectRatio,
        imageSize: CONFIG.request.imageSize,
      },
    },
  };
  const work = mkdtempSync(join(tmpdir(), `tree-board-${slug}-`));
  const reqPath = join(work, 'request.json');
  const respPath = join(work, 'response.json');
  const cleanup = () => { try { rmSync(work, { recursive: true, force: true }); } catch {} };
  writeFileSync(reqPath, JSON.stringify(body), 'utf8');

  const curl = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const curlPath = (p) => p.replace(/\\/g, '/');
  const args = [
    '--http1.1', '--silent', '--show-error', '--max-time', String(CONFIG.maxTimeSeconds ?? 300),
    '-o', curlPath(respPath), '-w', '%{http_code}', '-X', 'POST', CONFIG.endpoint,
    '-H', `x-goog-api-key: ${apiKey}`, '-H', 'Content-Type: application/json',
    '--data-binary', `@${curlPath(reqPath)}`,
  ];
  const started = Date.now();
  const r = spawnSync(curl, args, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const elapsedMs = Date.now() - started;
  if (r.error) { cleanup(); fail(`无法启动 ${curl}: ${r.error.message}`); }
  const httpCode = Number(String(r.stdout || '').trim());
  const raw = existsSync(respPath) ? readFileSync(respPath, 'utf8') : '';
  if (r.status !== 0 || httpCode !== 200) {
    cleanup();
    console.error(`生图请求失败: curl_exit=${r.status} http=${httpCode || 'n/a'} elapsed_ms=${elapsedMs}`);
    if (r.stderr) console.error(String(r.stderr).trim().slice(0, 2000));
    if (raw) console.error(raw.slice(0, 4000));
    process.exit(1);
  }

  let json;
  try { json = JSON.parse(raw); } catch (err) { cleanup(); fail(`响应不是有效 JSON: ${err.message}`); }
  if (json.error) { cleanup(); fail(JSON.stringify(json.error, null, 2)); }
  const candidate = json.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const textParts = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text);
  const imageParts = parts.filter((p) => p.inlineData?.data || p.inline_data?.data);
  const img = imageParts[imageParts.length - 1];
  if (!img) {
    cleanup();
    fail(`响应中没有图片。finishReason=${candidate?.finishReason ?? 'n/a'} text=${textParts.join(' ').slice(0, 500)}`);
  }
  const inline = img.inlineData ?? img.inline_data;
  const mime = inline.mimeType ?? inline.mime_type ?? 'image/png';
  const ext = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : '.png';
  const imgBuf = Buffer.from(inline.data, 'base64');
  const dims = imageDimensions(imgBuf, mime);
  const outPath = join(speciesDir, `${slug}-4view${ext}`);
  writeFileSync(outPath, imgBuf);

  const meta = {
    species: slug,
    provider: CONFIG.provider,
    endpoint: CONFIG.endpoint,
    model: CONFIG.model,
    prompt_file: `${slug}-prompt.txt`,
    prompt_chars: prompt.length,
    request_parameters: {
      responseModalities: CONFIG.request.responseModalities,
      aspectRatio: CONFIG.request.aspectRatio,
      imageSize: CONFIG.request.imageSize,
      thinkingLevel: CONFIG.thinkingLevel,
      n: CONFIG.n,
    },
    transport: 'curl --http1.1',
    response_id: json.responseId ?? null,
    model_version: json.modelVersion ?? null,
    finish_reason: candidate?.finishReason ?? null,
    prompt_feedback: json.promptFeedback ?? null,
    text_parts: textParts,
    output: {
      file: `${slug}-4view${ext}`,
      mime_type: mime,
      width_px: dims?.width ?? null,
      height_px: dims?.height ?? null,
      bytes: imgBuf.length,
      sha256: createHash('sha256').update(imgBuf).digest('hex').toUpperCase(),
    },
    generated_at_utc: new Date().toISOString(),
    elapsed_ms: elapsedMs,
    usage_metadata: json.usageMetadata ?? null,
    listed_price_reference_usd: CONFIG.listedPriceReferenceUsd,
    estimated_cost_usd: estimateCost(json.usageMetadata),
  };
  writeFileSync(join(speciesDir, `${slug}-generation.json`), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  cleanup();

  const exp = CONFIG.expectedOutput;
  const expectedMatch = mime === exp.mimeType && dims?.width === exp.width && dims?.height === exp.height;
  console.log(JSON.stringify({
    ok: expectedMatch,
    saved: outPath,
    metadata: join(speciesDir, `${slug}-generation.json`),
    mime, width: dims?.width ?? null, height: dims?.height ?? null,
    bytes: imgBuf.length, expectedMatch,
    estimatedCostUsd: meta.estimated_cost_usd.total,
    count: imageParts.length,
  }, null, 2));
  if (!expectedMatch) {
    console.error(`规格不一致: 期望 ${exp.mimeType} ${exp.width}x${exp.height}，实际 ${mime} ${dims?.width ?? '?'}x${dims?.height ?? '?'}；请人工检查后再使用。`);
    process.exit(2);
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (invokedPath === import.meta.url) main();
