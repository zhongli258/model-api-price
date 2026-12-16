// OpenLux (New-API fork, www.openlux.ai; currency_type USD): page shows $ / 1M = model_ratio×2 × 分组倍率.
// Context tiers come from the fork's step_ratios (prompt/completion/cache step ratios per input-length step).
import { newapiExt } from './_v10_newapi_ext.js';
import { tierLabelOfRange } from '../../lib/common.js';

function tiers(m, api, baseTiers) {
  if (m.available === false) throw new Error('unavailable');
  const base = baseTiers(m);
  const st = m.step_ratios;
  if (!Array.isArray(st) || st.length < 2 || base.length !== 1) return base;
  const b = base[0]; let lo = 0;
  return st.map((s, i) => {
    const hi = i === st.length - 1 ? 0 : s.step_size; // last step: open-ended above the previous threshold
    const label = i === 0 ? `≤${s.step_size / 1000}K` : tierLabelOfRange(lo, hi);
    lo = s.step_size;
    const pr = s.prompt_step_ratio || 1, cr = s.cache_step_ratio || pr;
    const cs = s.completion_step_ratio || 1;
    return { label, in: b.in * pr, out: b.out * cs, cr: b.cr == null ? null : b.cr * cr };
  });
}

export default newapiExt({
  id: 'openlux', sym: '$',
  label: '[OpenLux](https://openlux.ai/)',
  source: '[价格页](https://openlux.ai/pricing) · [公开 API](https://www.openlux.ai/api/pricing)',
  recharge: '未找到公开比例（官网仅写 $1 起充、按量付费 USD）',
  pricingUrl: 'https://www.openlux.ai/api/pricing', statusUrl: 'https://www.openlux.ai/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  tiersOf: tiers,
  // 317 models / ~400 kept rows from a 1.1 MB response: if the Worker hits the 10 ms CPU limit, switch to 'lowest-group'
  // (one row per model+tier, cheapest group = the list's sample口径) to roughly divide makeRow work by 9.
  mode: 'per-group',
  checkStatus: sd => { if (sd.currency_type && sd.currency_type !== 'USD') throw new Error('currency changed: ' + sd.currency_type); },
});
