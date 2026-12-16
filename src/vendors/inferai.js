// InferAI Chat: page shows ¥ (Chinese UI). ¥ = API单价×1e6 × 分组倍率 × 充值倍率 U, U = mean of enabled payment_balance_pricing_tiers
// (v5: 0.1068); 2 decimals like the page. auto分组 shows the lowest-rate candidate group's price.
import { getJSON, makeRow, fnum } from '../lib/common.js';
import { sub2apiTiers, isTokenPricing } from '../lib/sub2api.js';

const API = 'https://inferaichat.com/api/v1/model-plaza';
const SETTINGS = 'https://inferaichat.com/api/v1/settings/public';
const SOURCE = '[模型广场](https://inferaichat.com/#/models) · [公开 API](https://inferaichat.com/api/v1/model-plaza)';

function rnd(x) {
  if (x == null) return null;
  const y = Math.round((x + 1e-12) * 100) / 100;
  return (y > 0 || x === 0) ? y : Number(x.toPrecision(2));
}

export default {
  id: 'inferai', url: API,
  async run({ today }) {
    const [api, st] = await Promise.all([getJSON(API), getJSON(SETTINGS)]);
    const s = st.data || {};
    const tiers = (s.payment_balance_pricing_tiers || []).filter(t => t.enabled !== false && t.multiplier > 0).map(t => t.multiplier);
    const U = tiers.length ? tiers.reduce((a, b) => a + b, 0) / tiers.length : (s.payment_balance_recharge_multiplier || 1);
    const d = api.data;
    if (!d || !Array.isArray(d.groups)) throw new Error('unexpected response shape');
    const gname = Object.fromEntries(d.groups.map(g => [g.id, g.name]));
    const rows = []; let skipped = 0;
    for (const g of d.groups) {
      for (const m of g.models || []) {
        let rate = g.rate_multiplier, pricing = m.pricing || {}, glabel = g.name;
        if (m.auto_candidate_rates && m.auto_candidate_rates.length) {
          const c = [...m.auto_candidate_rates].sort((a, b) => a.rate_multiplier - b.rate_multiplier || a.group_id - b.group_id)[0];
          rate = c.rate_multiplier; pricing = c.pricing || {};
          glabel = `${g.name}（自动→${gname[c.group_id] ?? c.group_id}）`;
        }
        if (!isTokenPricing(pricing)) { skipped++; continue; }
        for (const t of sub2apiTiers(pricing)) {
          const f = v => (v == null ? null : rnd(v * 1e6 * rate * U));
          rows.push(makeRow('inferai', {
            sku: m.name, group: glabel, cond: `${g.name}；${t.label}`, sym: '¥', vals: [f(t.in), f(t.out), null], today, source: SOURCE,
            note: `页面实际¥ = 原始⛁(API单价×1e6) × 渠道倍率 ${rate}x × 充值倍率 ${U.toFixed(4)}（充值档平均）；页面保留2位小数；缓存价页面未显示（v15 起不再推算）`,
          }));
        }
      }
    }
    return { rows, skipped, info: { recharge_multiplier: Number(U.toFixed(6)) } };
  },
};
