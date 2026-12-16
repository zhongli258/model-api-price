// Shared helpers: number formatting, row construction (schema identical to data.json rows), tiers, series.
import META from '../meta.js';
import { canonCompareKey } from './canon.js';
import { auditPricingResponse } from './field-audit.js';

export const U_USD = 'USD / per 1M tokens';
export const U_CNY = 'CNY / per 1M tokens';
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export function fnum(x, sig = 7) { // v15: 7 (was 6) so values like OrangeSoda ¥16.93575 are not cut
  if (x === null || x === undefined || !Number.isFinite(x)) return '';
  let s = Number(Number(x).toPrecision(sig)).toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0' || s === '') s = '0';
  return s;
}

export function priceStr(sym, x) {
  return x === null || x === undefined ? '不可用（页面未显示）' : `${sym}${fnum(x)}/1M tokens`;
}

// Model family (系列) used by the page's model filter.
const SERIES = [
  [/claude|^anthropic\//, 'Claude'], [/^(openai\/)?(gpt|chatgpt|o\d|codex)|^openai\//, 'GPT'],
  [/deepseek/, 'DeepSeek'], [/glm|zhipu|^z-ai\//, 'GLM'], [/qwen|qwq|^alibaba\//, 'Qwen'], [/gemini|gemma|^google\//, 'Gemini'],
  [/grok|^x-ai\//, 'Grok'], [/kimi|moonshot/, 'Kimi'], [/minimax|abab/, 'MiniMax'], [/doubao|^seed|bytedance/, 'Doubao'],
  [/llama/, 'Llama'], [/mistral|mixtral|codestral|devstral|magistral/, 'Mistral'], [/ernie|^baidu\//, 'ERNIE'],
  [/hunyuan|^tencent\//, 'Hunyuan'], [/^step|stepfun/, 'Step'], [/^amazon\/|^nova-/, 'Amazon'], [/^command|cohere/, 'Cohere'],
];
export function seriesOf(sku) {
  const s = String(sku).toLowerCase();
  for (const [re, name] of SERIES) if (re.test(s)) return name;
  return '其他';
}

// identity used for the "同 SKU 最低" comparison: canonical model name (v8), batch rows as their own class
export function identOf(row) {
  return row.cmpKey || canonCompareKey(row.values[1]);
}

export function tierLabelOfRange(min, max) {
  const k = n => (n % 1000 === 0 ? `${n / 1000}K` : `${n}`);
  if (!min && max) return `≤${k(max)}`;
  if (min && !max) return `>${k(min)}`;
  if (min && max) return `${k(min)}–${k(max)}`;
  return '标准档';
}

/**
 * Build one row in the data.json schema.
 * vals: [in, out, cacheRead] numbers (already in the displayed unit per 1M tokens) or null.
 */
export function makeRow(vendor, { sku, group, cond, sym, vals, note, source, today, series, label }) {
  const m = META[vendor] || {};
  const raws = vals.map(v => (v === null || v === undefined || !Number.isFinite(v) ? '' : fnum(v)));
  const strs = vals.map((v, i) => (raws[i] === '' ? '不可用（页面未显示）' : `${sym}${raws[i]}/1M tokens`));
  return {
    values: [series || seriesOf(sku), '`' + sku + '`', label || m.label || vendor, group, cond, strs[0], strs[1], strs[2],
      `【自动刷新 ${today}】${note}`, source || m.source || '', m.recharge || '未找到公开比例'],
    rawPrices: raws,
    priceUnit: sym === '$' ? U_USD : U_CNY,
    lowest: false,
    priceClass: sym === '$' ? 'USD' : 'CNY',
    vendor, refresh: 'auto', last_verified: today,
  };
}

export async function getJSON(url, opts = {}) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'zh-CN,zh;q=0.9', ...(opts.headers || {}) },
    cf: { cacheTtl: 0 },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url} ${text.slice(0, 120).replace(/\s+/g, ' ')}`);
  if (/^\s*</.test(text)) {
    const blocked = /cf-chl|challenge-platform|Just a moment|Attention Required/i.test(text);
    throw new Error(`${blocked ? 'blocked by Cloudflare challenge' : 'HTML instead of JSON'} ${url}`);
  }
  let j;
  try { j = JSON.parse(text); } catch (e) { throw new Error(`bad JSON ${url}: ${e.message}`); }
  if (url.includes('/api/pricing') || url.includes('model-plaza')) auditPricingResponse(url, j);
  return j;
}

export async function getText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'zh-CN,zh;q=0.9' } });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return t;
}
