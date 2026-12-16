// Crab AI: page shows ¥ (CNY / 百万 Tokens) = 原价 × 线路倍率. Tiers from pricing_tiers (context / 闲时 time windows).
import { getJSON, makeRow } from '../lib/common.js';

const API = 'https://crab-ai.net/api/v1/models/catalog';

export default {
  id: 'crab', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!d || !Array.isArray(d.models)) throw new Error('unexpected response shape');
    const groups = Object.fromEntries((d.groups || []).filter(g => g.available !== false).map(g => [g.id, g]));
    const rows = []; let skipped = 0;
    const NOTE = '页面显示 ¥，单位 CNY / 百万 Tokens；价格 = 原价 × 线路倍率';
    for (const m of d.models) {
      if (m.billing_mode !== 'token' || !m.official_prices || m.official_prices.input_price == null) { skipped++; continue; }
      // merge tiers with identical prices (e.g. two 闲时 windows)
      const tiers = [];
      for (const t of m.pricing_tiers || []) {
        const ctx = (t.conditions || []).find(c => c.kind === 'context');
        const tw = (t.conditions || []).filter(c => c.kind === 'time_window');
        let label = ctx ? `上下文 >${ctx.min_tokens}` : (t.name || t.id);
        if (tw.length) label = t.name || '时段';
        const key = JSON.stringify(t.prices) + label;
        const ex = tiers.find(x => x.key === key);
        const win = tw.map(c => `${c.start_time}–${c.end_time}`);
        if (ex) ex.win.push(...win); else tiers.push({ key, label, prices: t.prices, win, isTime: tw.length > 0 });
      }
      const hasTime = tiers.some(t => t.isTime);
      for (const gid of m.groups || []) {
        const g = groups[gid];
        if (!g) continue;
        const k = g.base_multiplier;
        const f = v => (v == null ? null : v * 1e6 * k);
        const op = m.official_prices;
        const baseLabel = hasTime ? '高峰（其余时段，原价）' : (tiers.length ? '标准上下文档' : '标准档');
        rows.push(makeRow('crab', { sku: m.model, group: g.name, cond: `组 ${g.name}；${baseLabel}`, sym: '¥', today,
          vals: [f(op.input_price), f(op.output_price), f(op.cache_read_price)], note: `${NOTE}（线路倍率 ${k}x）` }));
        for (const t of tiers) {
          const p = t.prices;
          const lab = t.isTime ? `${t.label}（UTC+8：${t.win.join('、')}）` : t.label;
          rows.push(makeRow('crab', { sku: m.model, group: g.name, cond: `组 ${g.name}；${lab}`, sym: '¥', today,
            vals: [f(p.input_price), f(p.output_price), f(p.cache_read_price)], note: `${NOTE}（线路倍率 ${k}x）` }));
        }
      }
    }
    return { rows, skipped };
  },
};
