// API易 APIYI (api.apiyi.com): New-API fork (shell-api) — public /api/pricing + /api/status. Status: quota_display_type USD,
// custom rate 1 => page shows $ / 1M = 基础价 (model_ratio×2, or billing_expr tiers) × 分组倍率. One row per public group
// (enable_groups ∩ group_ratio; label = usable_group display name). ModelConditionalPricing is not used: every whitelisted model that
// carries it also carries an equivalent billing_expr.
import { newapiExt } from './_v10_newapi_ext.js';

const API = 'https://api.apiyi.com';
const groupsOf = (m, api) => {
  const gr = api.group_ratio || {}, ug = api.usable_group || {};
  return (m.enable_groups || []).filter(g => g in gr).map(g => ({ g, label: ug[g] && ug[g] !== g ? `${ug[g]}（${g}）` : g, k: gr[g] }));
};
// v16 (user rule 2026-11-28: when a page offers both $ and ¥, use its ¥ numbers): /modelmak has a 「Recharge Price」 switch that
// reveals a currency select USD / CNY / Custom; CNY (Recharge Price off) = $ price × usd_exchange_rate (7.3 from /api/status),
// shown with 3 decimals (toFixed(3), trailing zeros dropped: 0.375×7.3 → ¥2.737, 1.875×7.3 → ¥13.688). Recharge Price ON gives × price
// (7) instead — that is the recharge view, not used.
export default newapiExt({
  id: 'apiyi', sym: '¥',
  label: '[API易 APIYI](https://api.apiyi.com/)',
  source: '[价格页](https://api.apiyi.com/pricing) · [公开 API](https://api.apiyi.com/api/pricing) · [文档](https://docs.apiyi.com/models)',
  recharge: '按 1:7 固定汇率充值，充值赠送后约 83–91 折（其文档页口径）',
  pricingUrl: API + '/api/pricing', statusUrl: API + '/api/status',
  rule: '页面 CNY 显示（货币选 CNY，Recharge Price 关）¥ / 1M；¥ = 基础价（model_ratio×2 或 billing_expr 分档）× 分组倍率 × 站点汇率 usd_exchange_rate，页面保留 3 位小数',
  factor: sd => { const r = Number(sd.usd_exchange_rate); if (!(r > 1)) throw new Error('usd_exchange_rate missing/1 in /api/status: ' + sd.usd_exchange_rate); return r; },
  round: v => Number(v.toFixed(3)),
  checkStatus: sd => { if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('quota_display_type changed: ' + sd.quota_display_type); },
  groupsOf,
});
