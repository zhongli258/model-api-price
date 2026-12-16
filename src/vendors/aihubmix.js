// AIHubMix: model page shows $ / M tokens = /api/v1/models pricing (LLM types only).
// Tiers come from pricing_lines (context tiers and peak time windows) when present, else pricing + pricing.tiers.
import { getJSON, makeRow } from '../lib/common.js';

const API = 'https://aihubmix.com/api/v1/models';
const K = n => (n % 1000 === 0 ? `${n / 1000}K` : (n % 1000 === 1 ? `${(n - 1) / 1000}K` : `${n}`));

function linesTiers(lines) {
  const by = new Map();
  for (const l of lines) {
    if (l.unit !== 'million_tokens' || !['prompt_tokens', 'completion_tokens', 'cached_tokens'].includes(l.billable)) continue;
    const t = l.tier || {};
    const key = JSON.stringify([t.name, t.min_tokens, t.max_tokens, t.time_condition || null]);
    if (!by.has(key)) by.set(key, { t, in: null, out: null, cr: null });
    const x = by.get(key);
    if (l.billable === 'prompt_tokens') x.in = l.cost_usd; else if (l.billable === 'completion_tokens') x.out = l.cost_usd; else x.cr = l.cost_usd;
  }
  const tiers = [...by.values()].filter(x => x.in != null && x.out != null);
  const hasTime = tiers.some(x => x.t.time_condition);
  return tiers.map(x => {
    const t = x.t, min = t.min_tokens || 0, max = t.max_tokens ?? -1;
    let label;
    if (t.time_condition) label = `Peak（${t.time_condition.timezone || 'UTC'} ${(t.time_condition.ranges || []).join('、')}）`;
    else if (min <= 0 && max < 0) label = hasTime ? 'Off-peak（其余时段）' : '标准档';
    else if (min <= 0) label = `Input ≤${K(max)} tokens`;
    else if (max < 0) label = `Input >${K(min)} tokens`;
    else label = `Input ${K(min)}–${K(max)} tokens`;
    return { label, in: x.in, out: x.out, cr: x.cr };
  });
}

export default {
  id: 'aihubmix', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0;
    for (const m of d) {
      const p = m.pricing || {};
      if (!/(^|,)llm(,|$)/.test(m.types || '') || p.input == null || p.output == null || (m.retire_stage && m.retire_stage !== 'active') || (p.input === 0 && p.output === 0)) { skipped++; continue; } // $0 free / non-token entries skipped
      let tiers = m.pricing_lines ? linesTiers(m.pricing_lines) : [];
      if (!tiers.length) {
        const ct = (p.tiers || []).filter(t => t.tier && t.tier.type === 'context');
        tiers = [{ label: ct.length ? `Input ≤${K(ct[0].tier.size)} tokens` : '标准档', in: p.input, out: p.output, cr: p.cache_read ?? null }];
        ct.forEach(t => tiers.push({ label: `Input >${K(t.tier.size)} tokens`, in: t.input, out: t.output, cr: t.cache_read ?? null }));
      }
      const source = `[官网模型详情](https://aihubmix.com/model/${m.model_id})`;
      for (const t of tiers) {
        rows.push(makeRow('aihubmix', { sku: m.model_id, group: '默认（站点无分组）', cond: t.label, sym: '$', vals: [t.in, t.out, t.cr], today,
          note: '页面显示 $ / M tokens（官网模型页直接报价）', source }));
      }
    }
    return { rows, skipped };
  },
};
