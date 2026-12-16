// OfoxAI (ofox.ai): public catalog https://api.ofox.ai/v1/models/catalog?limit=500&include_deprecated=true.
// pricing.input / output / input_cache_read are strings in $ per token -> ×1e6 = $ / 1M (page shows $ / M tokens). No groups.
// context_price_tiers (null for every model as of 2026-11-28) -> one extra row per tier; deprecated models are kept but marked in 条件.
import { getJSON, row, keep, num, NOGROUP } from './_v10c.js';

const ID = 'ofox', URL = 'https://api.ofox.ai/v1/models/catalog?limit=500&include_deprecated=true';
const LABEL = '[OfoxAI](https://ofox.ai/)';
const SOURCE = '[模型广场](https://ofox.ai/models) · [公开 API](https://api.ofox.ai/v1/models/catalog)';
const RECHARGE = '未找到公开比例（第三方与 GitHub 清单称其 0% 加价）';
const NOTE = '页面显示 $ / M tokens；公开目录 API 的 pricing 为 $/token，已 ×1,000,000';
const M = v => { const n = num(v); return n == null ? null : Math.round(n * 1e6 * 1e9) / 1e9; };

// shape of context_price_tiers is not observed live yet: accept {threshold|min_tokens|above|gt|gte|context_gt, input, output, input_cache_read} or {pricing:{...}}
function ctxTiers(m) {
  const T = Array.isArray(m.context_price_tiers) ? m.context_price_tiers : [];
  const out = [];
  for (const t of T) {
    const p = t.pricing || t;
    const th = num(t.threshold ?? t.threshold_tokens ?? t.min_tokens ?? t.min_context ?? t.above ?? t.context_gt ?? t.gt ?? t.gte);
    const i = M(p.input ?? p.prompt), o = M(p.output ?? p.completion);
    if (i == null && o == null) continue;
    out.push({ label: th != null ? `输入 >${th >= 1000 ? `${+(th / 1000).toFixed(1)}K` : th}` : '长上下文档', in: i, out: o, cr: M(p.input_cache_read ?? p.cache_read) });
  }
  return out;
}

export default {
  id: ID, url: URL,
  async run({ today }) {
    const j = await getJSON(URL);
    if (!Array.isArray(j.data)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0, tiered = 0;
    for (const m of j.data) {
      if (m.mode && m.mode !== 'chat') { filtered++; continue; }
      if (!keep(m.id)) { filtered++; continue; }
      const p = m.pricing || {};
      const i = M(p.input), o = M(p.output);
      if (i == null && o == null) { skipped++; continue; }
      const dep = m.is_deprecated ? '；已弃用（is_deprecated）' : '';
      const base = { in: i, out: o, cr: M(p.input_cache_read) };
      const extra = ctxTiers(m);
      if (extra.length) tiered++;
      for (const t of [{ ...base, label: extra.length ? '标准档（基础上下文）' : '标准档' }, ...extra]) rows.push(row(ID, RECHARGE, {
        sku: m.id, group: NOGROUP, cond: t.label + dep, sym: '$', vals: [t.in, t.out, t.cr], today, note: NOTE, label: LABEL, source: SOURCE,
      }));
    }
    return { rows, skipped, info: { models: j.data.length, filtered_out: filtered, with_context_tiers: tiered } };
  },
};
