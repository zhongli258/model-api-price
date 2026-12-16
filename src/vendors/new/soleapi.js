// SoleAPI soleapi.com: custom platform, public /api/public/models (page soleapi.com/zh/models shows ¥ / 1M,
// Credits settlement, 1 Credit ≈ ¥1). Price = charges price (per_M_tokens) × priceMultiplier (lowest group).
// Restored 2026-12-13 from the production bundle (local source was missing; logic identical to live).
import { getJSON, makeRow } from '../../lib/common.js';
import { whitelistFamily } from '../../lib/whitelist.js';
import { withRecharge } from './_v10_newapi_ext.js';

const URL_ = 'https://soleapi.com/api/public/models';
const LABEL = '[SoleAPI](https://soleapi.com/)';
const SOURCE = '[模型列表](https://soleapi.com/zh/models) · [公开 API](https://soleapi.com/api/public/models)';
const RECHARGE = '1 Credit ≈ ¥1（页面参考价；结算以 Credits 为准）';
const r2 = v => (v == null ? null : Number(v.toFixed(2)));
const r3 = v => (v == null ? null : Number(v.toFixed(3)));
const charge = (m, t) => {
  const s = m.charges && m.charges[t];
  if (!s || s.unit !== 'per_M_tokens') return null;
  const a = Number(s.price);
  return Number.isFinite(a) ? a : null;
};

export default {
  id: 'soleapi', url: URL_,
  async run({ today }) {
    const t = await getJSON(URL_);
    const list = t && t.data && t.data.list;
    if (!Array.isArray(list)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0;
    for (const n of list) {
      const r = n.canonicalName;
      if (!n.available || !whitelistFamily(r)) { skipped++; continue; }
      const chans = Array.isArray(n.channels) ? n.channels : [];
      let p = Number(n.priceMultiplier);
      if (!Number.isFinite(p) || p <= 0) {
        if (!chans.length) { skipped++; continue; }
        p = Math.min(...chans.map(h => Number(h.multiplier)).filter(Number.isFinite));
      }
      if (!Number.isFinite(p) || p <= 0) { skipped++; continue; }
      const cheapest = chans.reduce((h, f) => (Number(f.multiplier) < Number(h.multiplier) ? f : h), chans[0]);
      const k = charge(n, 'prompt'), c = charge(n, 'completion'), u = charge(n, 'cache_read');
      if (k == null && c == null) { skipped++; continue; }
      rows.push(withRecharge(makeRow('soleapi', {
        sku: r, group: (cheapest && cheapest.name) || '默认分组', cond: '标准档', sym: '¥',
        vals: [r2(k == null ? null : k * p), r2(c == null ? null : c * p), r3(u == null ? null : u * p)], today,
        note: `页面显示 ¥ / 1M（Credits 结算，1 Credit ≈ ¥1）；价格 = 价目 × 分组倍率 ${p}x（${chans.length} 个分组，取最低）`,
        label: LABEL, source: SOURCE,
      }), RECHARGE));
    }
    return { rows, skipped, info: { total: list.length } };
  },
};
