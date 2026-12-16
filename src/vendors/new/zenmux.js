// ZenMux (zenmux.ai): public OpenAI-style catalog https://zenmux.ai/api/v1/models. pricings.prompt / completion / input_cache_read
// are arrays of {value ($/1M, unit perMTokens), conditions?}; tiered models carry conditions.prompt_tokens {unit:kTokens, gte|gt, lt|lte}
// (values may be strings) and a few Qwen/Doubao models also completion_tokens. One row per tier. These values are the already-discounted
// price the site bills (we use this endpoint, not the list price). No groups.
import { getJSON, row, keep, num, kfmt, NOGROUP } from './_v10c.js';

const ID = 'zenmux', URL = 'https://zenmux.ai/api/v1/models';
const LABEL = '[ZenMux](https://zenmux.ai/)';
const SOURCE = '[模型广场](https://zenmux.ai/models) · [公开 API](https://zenmux.ai/api/v1/models)';
const RECHARGE = '官网首页称充值收 5% service fee、有减免活动（非汇率比例）';
const NOTE = '页面显示 $ / 1M tokens；取公开 API /api/v1/models 的 pricings（已含折扣的实收价），按 prompt_tokens 分档逐档列出';

const lower = c => (c ? num(c.gte ?? c.gt) ?? 0 : 0);
function rng(name, c) {
  if (!c) return '';
  const lo = num(c.gte ?? c.gt), hi = num(c.lt ?? c.lte);
  if ((!lo) && hi != null) return `${name} ${c.lt != null ? '<' : '≤'}${kfmt(hi)}`;
  if (lo && hi == null) return `${name} ${c.gt != null ? '>' : '≥'}${kfmt(lo)}`;
  if (lo && hi != null) return `${name} ${kfmt(lo)}–${kfmt(hi)}`;
  return '';
}
const unitOk = x => x && (x.unit == null || x.unit === 'perMTokens') && (x.currency == null || x.currency === 'USD');

export function zenmuxTiers(p) {
  const P = (p.prompt || []).filter(unitOk), C = (p.completion || []).filter(unitOk), R = (p.input_cache_read || []).filter(unitOk);
  if (!P.length || !C.length) return null;
  const key = x => lower(x.conditions && x.conditions.prompt_tokens);
  const pick = (arr, L) => arr.find(x => key(x) === L) || (arr.length === 1 ? arr[0] : null);
  const out = [];
  for (const pe of P) {
    const L = key(pe);
    let outs = C.filter(x => key(x) === L);
    if (!outs.length) outs = C.length === 1 ? C : [];
    const cr = pick(R, L);
    const pl = rng('输入', pe.conditions && pe.conditions.prompt_tokens);
    for (const ce of outs) {
      const cl = rng('输出', ce.conditions && ce.conditions.completion_tokens);
      out.push({ label: [pl, cl].filter(Boolean).join('，') || '标准档', in: num(pe.value), out: num(ce.value), cr: cr ? num(cr.value) : null });
    }
  }
  return out.length ? out : null;
}

export default {
  id: ID, url: URL,
  async run({ today }) {
    const j = await getJSON(URL);
    const list = Array.isArray(j) ? j : j.data;
    if (!Array.isArray(list)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of list) {
      if (!keep(m.id)) { filtered++; continue; }
      const t = m.pricings && zenmuxTiers(m.pricings);
      if (!t) { skipped++; continue; }
      for (const x of t) rows.push(row(ID, RECHARGE, {
        sku: m.id, group: NOGROUP, cond: x.label, sym: '$', vals: [x.in, x.out, x.cr], today, note: NOTE, label: LABEL, source: SOURCE,
      }));
    }
    return { rows, skipped, info: { models: list.length, filtered_out_by_whitelist: filtered } };
  },
};
