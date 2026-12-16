// 老张 API LaoZhang (api.laozhang.ai): New-API fork (shell-api) — public /api/pricing + /api/status. Status: quota_display_type USD,
// custom rate 1 => page shows $ / 1M = 基础价 (model_ratio×2, or billing_expr tiers) × 分组倍率. One row per public group
// (enable_groups ∩ group_ratio; label = usable_group display name). ModelConditionalPricing is not used: every whitelisted model that
// carries it also carries an equivalent billing_expr.
import { newapiExt } from './_v10_newapi_ext.js';

const API = 'https://api.laozhang.ai';
const groupsOf = (m, api) => {
  const gr = api.group_ratio || {}, ug = api.usable_group || {};
  return (m.enable_groups || []).filter(g => g in gr).map(g => ({ g, label: ug[g] && ug[g] !== g ? `${ug[g]}（${g}）` : g, k: gr[g] }));
};
export default newapiExt({
  id: 'laozhang', sym: '$',
  label: '[老张 API（LaoZhang）](https://api.laozhang.ai/)',
  source: '[价格页](https://api.laozhang.ai/pricing) · [公开 API](https://api.laozhang.ai/api/pricing) · [文档](https://docs.laozhang.ai/en/models)',
  recharge: '未找到公开比例',
  pricingUrl: API + '/api/pricing', statusUrl: API + '/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价（model_ratio×2 或 billing_expr 分档）× 分组倍率',
  checkStatus: sd => { if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('quota_display_type changed: ' + sd.quota_display_type); },
  groupsOf,
});
