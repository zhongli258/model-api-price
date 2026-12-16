// PackyAPI (New-API fork, www.packyapi.ai; quota_display_type USD): page shows "$ /M" =
//   基础价 (model_ratio×2) × 分组倍率 × 模型分组倍率 (model_group_ratio[group][model], default 1).
// Context tiers: tiers[{threshold, ratio, output_ratio}] (ratio applies to input+cache, output_ratio ?? ratio to output), as the page's py().
// Peak pricing (peak_pricing.rules, Asia/Shanghai) is NOT applied: rows show off-peak prices and the note states the peak window × factor
// (the page multiplies while a window is active — e.g. the list's deepseek-v4-pro $4.5/$13.5 sample was taken in peak).
// price_currency=CNY models are still displayed with "$" on the page (list flags the unit as uncertain).
import { newapiExt } from './_v10_newapi_ext.js';

const k = n => (n % 1000 === 0 ? `${n / 1000}K` : `${n}`);
function tiers(m, api, baseTiers) {
  const base = baseTiers(m);
  const T = Array.isArray(m.tiers) ? [...m.tiers].sort((a, b) => a.threshold - b.threshold) : [];
  if (!T.length || base.length !== 1) return base;
  const b = base[0];
  const out = [{ label: `≤${k(T[0].threshold)}`, in: b.in, out: b.out, cr: b.cr }];
  T.forEach((t, i) => {
    const n = T[i + 1], r = t.ratio || 1, ro = t.output_ratio || r;
    out.push({ label: n ? `${k(t.threshold)}–${k(n.threshold)}` : `>${k(t.threshold)}`, in: b.in * r, out: b.out * ro, cr: b.cr == null ? null : b.cr * r });
  });
  return out;
}

export default newapiExt({
  id: 'packyapi', sym: '$',
  label: '[PackyAPI](https://www.packyapi.ai/)',
  source: '[价格页](https://www.packyapi.ai/pricing) · [公开 API](https://www.packyapi.ai/api/pricing)',
  recharge: '未找到公开比例',
  pricingUrl: 'https://www.packyapi.ai/api/pricing', statusUrl: 'https://www.packyapi.ai/api/status',
  rule: '页面显示 $ /M（1M tokens）；价格 = 基础价 × 分组倍率 × 模型分组倍率',
  tiersOf: tiers,
  groupsOf: (m, api) => {
    const gr = api.group_ratio || {}, mgr = api.model_group_ratio || {}, inactive = new Set(api.inactive_groups || []);
    return (m.enable_groups || []).filter(g => g in gr && !inactive.has(g)).map(g => {
      const x = (mgr[g] && mgr[g][m.model_name]) ?? 1;
      return { g, label: g, k: gr[g] * x, ratioText: `${g} ${gr[g]}x${x !== 1 ? ` × 模型分组倍率 ${x}` : ''}` };
    });
  },
  noteOf: (m, G, api) => {
    let s = '';
    const pp = api.peak_pricing;
    if (pp && pp.enabled) for (const r of pp.rules || []) {
      if (r.enabled && (r.models || []).includes(m.model_name)) s += `；高峰（${r.timezone} 周${(r.weekdays || []).join('')} ${(r.windows || []).join('、')}）×${r.factor}，此行为非高峰价`;
    }
    if (m.price_currency === 'CNY') s += '；接口 price_currency=CNY 但页面标 $（计价币种存疑，见清单注）';
    return s;
  },
  checkStatus: sd => { if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type); },
});
