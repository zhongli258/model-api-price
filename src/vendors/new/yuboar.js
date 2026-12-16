// 2026-12-13 (veridrop batch 2) Yuboar API api.yuboar.com: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'yuboar', sym: '$',
  label: '[Yuboar API](https://api.yuboar.com/)',
  source: '[模型广场](https://api.yuboar.com/pricing) · [公开 API](https://api.yuboar.com/api/pricing)',
  recharge: '¥1 = $1 额度（/api/status price 1）',
  pricingUrl: 'https://api.yuboar.com/api/pricing', statusUrl: 'https://api.yuboar.com/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
