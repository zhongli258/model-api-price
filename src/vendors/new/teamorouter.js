// TeamoRouter (teamorouter.com): public JSON https://teamorouter.com/v1/models/pricing ($ / 1M; home page price table).
// route_quotes.low_price.cost = the price the page shows; route_quotes.premium.cost = second (premium route) row.
// context_tier_pricing {threshold_tokens, input_multiplier, output_multiplier, additional_tiers[]} -> extra rows above the threshold
// (cache read × input_multiplier, same rule ZenMux/OpenAI publish for these models — derived, see note). per_image models skipped.
import { getJSON, row, keep, num } from './_v10c.js';

const ID = 'teamorouter', URL = 'https://teamorouter.com/v1/models/pricing';
const LABEL = '[TeamoRouter](https://teamorouter.com/)';
const SOURCE = '[价格表](https://teamorouter.com/) · [公开 API](https://teamorouter.com/v1/models/pricing)';
const RECHARGE = '未找到公开比例';
const ROUTES = [['low_price', '低价线路（low_price，页面默认价）'], ['premium', '高级线路（premium）']];
const k = n => (n % 1000 === 0 ? `${n / 1000}K` : `${n}`);

export default {
  id: ID, url: URL,
  async run({ today }) {
    const j = await getJSON(URL);
    const list = j.models;
    if (!Array.isArray(list)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of list) {
      if (m.billing_mode !== 'token') { filtered++; continue; }
      if (!keep(m.id)) { filtered++; continue; }
      const rq = m.route_quotes || (m.cost ? { low_price: { cost: m.cost, discount_rate: m.discount_rate } } : {});
      const ct = m.context_tier_pricing;
      const tiers = [{ label: ct ? `输入 ≤${k(ct.threshold_tokens)}` : '标准档', mi: 1, mo: 1 }];
      if (ct) {
        const all = [ct, ...(ct.additional_tiers || [])];
        all.forEach((t, i) => {
          const nx = all[i + 1];
          tiers.push({ label: nx ? `输入 ${k(t.threshold_tokens)}–${k(nx.threshold_tokens)}` : `输入 >${k(t.threshold_tokens)}`,
            mi: num(t.input_multiplier) || 1, mo: num(t.output_multiplier) || 1, derived: true });
        });
      }
      let n = 0;
      for (const [rk, rlabel] of ROUTES) {
        const q = rq[rk]; const c = q && q.cost;
        if (!c) continue;
        const i = num(c.input), o = num(c.output), cr = num(c.cache_read ?? c.cached_input);
        if (i == null && o == null) continue;
        const disc = num(q.discount_rate);
        for (const t of tiers) {
          const f = (v, x) => (v == null ? null : Math.round(v * x * 1e9) / 1e9);
          rows.push(row(ID, RECHARGE, {
            sku: m.id, group: rlabel, cond: `${rlabel}；${t.label}`, sym: '$', vals: [f(i, t.mi), f(o, t.mo), f(cr, t.mi)], today, label: LABEL, source: SOURCE,
            note: `页面显示 $ / 1M tokens（route_quotes.${rk}.cost${disc != null ? `，约官方价 ×${+disc.toFixed(4)}` : ''}）` +
              (t.derived ? `；长上下文档 = 基础价 × 输入 ${t.mi}× / 输出 ${t.mo}×（context_tier_pricing；缓存读取按输入倍率推算）` : ''),
          }));
          n++;
        }
      }
      if (!n) skipped++;
    }
    return { rows, skipped, info: { models: list.length, filtered_out: filtered } };
  },
};
