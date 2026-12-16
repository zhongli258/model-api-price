// MoonUp: marketplace card price is the final USD / 1M Token (group rate already included; regular, not fast).
import { getJSON, makeRow, tierLabelOfRange } from '../lib/common.js';

const API = 'https://moonup.dev/api/v1/marketplace/models';

function timeNote(tp) {
  if (!tp || !tp.periods || !tp.periods.length) return '';
  return `；${tp.timezone || 'UTC'} ` + tp.periods.map(p => `${p.start_time.slice(0, 5)}–${p.end_time.slice(0, 5)}`).join('、') +
    ` 各 ${tp.periods.map(p => p.multiplier + 'x').filter((v, i, a) => a.indexOf(v) === i).join('/')}${tp.weekdays_only ? '（仅工作日）' : ''}`;
}

export default {
  id: 'moonup', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0;
    for (const g of d) {
      for (const m of g.models || []) {
        const p = m.pricing || {};
        if (p.pricing_mode !== 'token' || p.price_status !== 'priced') { skipped++; continue; }
        const tiers = p.context_intervals && p.context_intervals.length
          ? p.context_intervals.map(it => ({ label: `context ${tierLabelOfRange(it.min_tokens || 0, it.max_tokens || 0)}`, it }))
          : [{ label: 'standard', it: p }];
        for (const { label, it } of tiers) {
          if (it.input_price_per_token == null) continue;
          const f = v => (v == null ? null : v * 1e6);
          rows.push(makeRow('moonup', {
            sku: m.id, group: g.name, cond: `${g.name}; ${label}; regular`, sym: '$', today,
            vals: [f(it.input_price_per_token), f(it.output_price_per_token), f(it.cache_read_price_per_token)],
            note: `页面显示 “USD / 1M Token”，卡片价已含分组倍率（最终价）｜group id ${g.id}（倍率 ${g.rate_multiplier}x 仅供参考）${timeNote(p.time_pricing)}`,
          }));
        }
      }
    }
    return { rows, skipped };
  },
};
