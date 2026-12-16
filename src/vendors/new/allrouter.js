// AllRouter (New-API): page shows credits / 1M with $1 = 10 credits (status: quota_display_type CUSTOM, symbol "credits", rate 10).
// Row value in $ = credits ÷ 10 = 基础价(model_ratio×2 or billing_expr) × 分组倍率. One row per public group.
import { newapiExt } from './_v10_newapi_ext.js';
let CR = 10;
export default newapiExt({
  id: 'allrouter', sym: '$',
  label: '[AllRouter](https://allrouter.cc/)',
  source: '[价格页](https://allrouter.cc/pricing) · [公开 API](https://allrouter.cc/api/pricing)',
  recharge: '$1 = 10 credits（按美元原价到账）',
  pricingUrl: 'https://allrouter.cc/api/pricing', statusUrl: 'https://allrouter.cc/api/status',
  rule: '页面显示 credits / 1M；已换算为 $ = credits ÷ 10（$1 = 10 credits）；价格 = 基础价 × 分组倍率',
  checkStatus: sd => { if (sd.custom_currency_exchange_rate) CR = sd.custom_currency_exchange_rate; },
  noteOf: () => (CR !== 10 ? `；注意：站点当前 $1 = ${CR} credits` : ''),
});
