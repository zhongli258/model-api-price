// 2026-12-02 (user-submitted) 凌云API api.lingyunapi.xyz — custom React console with a model MARKET (stores × products).
// Public JSON (no login): GET /api/v1/market/products?limit=100 (+ next_cursor) → items[] {product_no, product_name, store_name,
// store_title, models, prices[] {model, kind, level, multiplier_ppm, rate:{token:{tiers[{up_to, input, output, cache_read…}],
// service_rates{fast|priority|ultrafast}}}, official_rate}, health}. Token rate values are micro-credits per 1M tokens: the
// market's price dialog (login-only page /market) shows 「当前计费单价」 = rate/1e6 site credit (额度, credit icon, no ¥/$)
// per 1M tokens, 2–9 decimals, next to 官价 × multiplier. 官价 equals the official USD list price (claude-opus-5-5 4/20),
// so 1 额度 is treated as USD-denominated credit ($ class) — judgement call, recharge ratio not public (redeem codes only).
// One row per product (= group, 「店铺 · 商品名」) × model × context tier, standard service only (fast/priority/ultrafast tabs
// omitted, as with kele's priority). level>0 member / exclusive prices skipped (signed-out list shows level 0 only).
import { getJSON, keep, row } from './_util.js';

const BASE = 'https://api.lingyunapi.xyz';
const LABEL = '[凌云API](https://api.lingyunapi.xyz/)';
const SOURCE = '[模型商场（需登录）](https://api.lingyunapi.xyz/market) · [公开 API](https://api.lingyunapi.xyz/api/v1/market/products?limit=100)';
const RECHARGE = '未找到公开比例（站内额度，兑换码充值；官价按美元标价）';
const mult = ppm => Number((ppm / 1e6).toFixed(6));
const val = s => (s == null || s === '' ? null : Number(s) / 1e6);
// tier label as the price dialog: K when divisible by 1000, else the plain token count with thousands separators
const k = n => (n % 1000 === 0 ? `${n / 1000}K` : n.toLocaleString('en-US'));
const tierLabel = (lo, up) => (up ? (lo ? `${k(lo)}–${k(up)}` : `≤${k(up)}`) : `>${k(lo)}`);
export const groupOf = it => `${it.store_name} · ${it.product_name}`;

export async function fetchProducts() {
  const items = []; let cur = null;
  for (let i = 0; i < 5; i++) {
    const d = await getJSON(`${BASE}/api/v1/market/products?limit=100${cur ? '&cursor=' + encodeURIComponent(cur) : ''}`);
    if (!Array.isArray(d.items)) throw new Error('unexpected response shape');
    items.push(...d.items); cur = d.next_cursor;
    if (!cur) break;
  }
  return items;
}

export default {
  id: 'lingyun',
  url: BASE + '/api/v1/market/products',
  async run({ today }) {
    const items = await fetchProducts();
    const rows = []; let skipped = 0;
    for (const it of items) {
      const g = groupOf(it);
      for (const p of it.prices || []) {
        const t = p.rate && p.rate.token;
        if (p.kind !== 'token' || !t || !Array.isArray(t.tiers)) { skipped++; continue; }
        if ((p.level || 0) > 0 || p.exclusive) { skipped++; continue; }
        if (!keep(p.model)) { skipped++; continue; }
        const m = p.multiplier_ppm > 0 ? mult(p.multiplier_ppm) : null;
        const multi = t.tiers.length > 1;
        let lo = 0;
        for (const tr of t.tiers) {
          const tier = multi ? tierLabel(lo, tr.up_to || 0) : '标准档';
          lo = tr.up_to || 0;
          const shop = it.store_title && it.store_title.name ? `（${it.store_title.name}）` : '';
          rows.push(row('lingyun', RECHARGE, {
            sku: p.model, group: g,
            cond: `${g}${m != null ? `（${m}×）` : ''}；${tier}`,
            sym: '$', vals: [val(tr.input), val(tr.output), val(tr.cache_read)], today,
            note: `模型商场「当前计费单价」= ${m != null ? `官价 × ${m}` : '商家自定价'}（站内额度 / 1M tokens，页面无币符，按美元额度计）；商品 ${it.product_name}，店铺 ${it.store_name}${shop}；标准服务档（fast/priority 另计未收录）`,
            label: LABEL, source: SOURCE,
          }));
        }
      }
    }
    return { rows, skipped, info: { products: items.length } };
  },
};
