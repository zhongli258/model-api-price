// UniAPI: each model's View Details lists Bridge / Default / 稳定 channel-group prices = base (2 × API input) × group discount.
// Discounts are only known for OpenAI (channel_type 1) and Anthropic (14) models; other channel types are skipped.
import { getJSON, makeRow } from '../lib/common.js';

const API = 'https://uniapi.ai/api/prices';
const UDISC = { 1: [['Bridge', 0.1], ['Default', 0.5], ['稳定', 0.88]], 14: [['Bridge', 0.28], ['Default', 0.88], ['稳定', 1.0]] };
const NOTE = d => `页面显示 $ /M；分组价 = 基础价 × 分组折扣 ${d}（OpenAI: Bridge 0.1 / Default 0.5 / 稳定 0.88；Anthropic: Bridge 0.28 / Default 0.88 / 稳定 1）`;

export default {
  id: 'uniapi', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0;
    for (const m of d) {
      if (m.type !== 'tokens' || m.currency !== 'USD' || !UDISC[m.channel_type] || m.input == null) { skipped++; continue; }
      const er = m.extra_ratios || {};
      const crr = er.cached_tokens ?? er.cached_read_tokens;
      // v15: base-tier label from the first threshold (Anthropic models break at 100K, OpenAI at 272K; was hard-coded ≤272K)
      const ths = Object.keys(m.tokens_range || {}).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
      const tiers = [{ label: ths.length ? `≤${ths[0] / 1000}K` : '标准档', input: m.input, output: m.output, crr }];
      for (const [th, t] of Object.entries(m.tokens_range || {})) {
        const e2 = t.extra_ratios || {};
        tiers.push({ label: `>${Number(th) / 1000}K`, input: t.input, output: t.output, crr: e2.cached_tokens ?? e2.cached_read_tokens ?? crr });
      }
      if (tiers.length === 1) tiers[0].label = '标准档';
      for (const [gname, disc] of UDISC[m.channel_type]) {
        for (const t of tiers) {
          const bi = 2 * t.input, bo = 2 * t.output;
          rows.push(makeRow('uniapi', {
            sku: m.model, group: gname, cond: `渠道分组 ${gname}（${Math.round((1 - disc) * 100)}% OFF）；页面 View Details 价格表；${t.label}`,
            sym: '$', vals: [bi * disc, bo * disc, t.crr == null ? null : bi * disc * t.crr], today, note: NOTE(disc),
          }));
        }
      }
    }
    return { rows, skipped };
  },
};
