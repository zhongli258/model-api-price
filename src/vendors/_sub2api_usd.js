// Shared runner for Sub2API sites whose model plaza shows "YOUR PRICE = 官方价 × 分组倍率" in $ (破晓 / 华龙 / SevenAI).
import { getJSON, makeRow } from '../lib/common.js';
import { sub2apiTiers, isTokenPricing, peakNote } from '../lib/sub2api.js';

/** [{mult, text}] for time_pricing periods with multiplier ≠ 1, grouped by multiplier */
export function timePeaks(tp) {
  if (!tp || !Array.isArray(tp.periods)) return [];
  const by = new Map();
  for (const x of tp.periods) {
    if (x.multiplier == null || x.multiplier === 1) continue;
    const w = `${String(x.start_time).slice(0, 5)}–${String(x.end_time).slice(0, 5)}`;
    if (!by.has(x.multiplier)) by.set(x.multiplier, []);
    by.get(x.multiplier).push(w);
  }
  const tz = tp.timezone === 'Asia/Shanghai' ? '北京时间' : (tp.timezone || 'UTC');
  return [...by].map(([mult, ws]) => ({ mult, text: `${tz} ${tp.weekdays_only ? '工作日 ' : ''}${ws.join('、')}` }));
}

export function sub2apiUsdVendor(id, url) {
  return {
    id, url,
    async run({ today }) {
      const d = (await getJSON(url)).data;
      if (!d || !Array.isArray(d.groups)) throw new Error('unexpected response shape');
      const rows = []; let skipped = 0;
      for (const g of d.groups) {
        const rate = g.rate_multiplier;
        for (const m of g.models || []) {
          const p = m.pricing || {};
          if (!isTokenPricing(p)) { skipped++; continue; }
          // v15: per-model time_pricing (峰谷计费, e.g. deepseek weekdays 09–12 / 14–18 ×2): the page lists the peak rows
          // separately ("Weekdays09:00–12:00", RATE = 分组倍率 × 时段倍数) — emit one 高峰 row per distinct multiplier.
          const peaks = timePeaks(m.time_pricing);
          for (const t of sub2apiTiers(p)) {
            for (const pk of [null, ...peaks]) {
              const k = rate * (pk ? pk.mult : 1);
              const f = v => (v == null ? null : v * 1e6 * k);
              rows.push(makeRow(id, {
                sku: m.name, group: g.name, cond: `${g.name}；${t.label}${pk ? `；高峰（${pk.text}）` : (peaks.length ? '；平时（非高峰时段）' : '')}`,
                sym: '$', vals: [f(t.in), f(t.out), f(t.cr)], today,
                note: `页面显示 $ / 1M tokens；YOUR PRICE = 官方价 × 分组倍率（本组 ${rate}x${pk ? `，高峰时段 ×${pk.mult} → ${Number(k.toPrecision(6))}x` : ''}${peakNote(g)}）`,
              }));
            }
          }
        }
      }
      return { rows, skipped };
    },
  };
}
