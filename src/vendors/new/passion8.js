// 2026-12-13 (veridrop batch 1) Passion8 API passion8.cc: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'passion8', sym: '$',
  label: '[Passion8 API](https://passion8.cc/)',
  source: '[模型广场](https://passion8.cc/pricing) · [公开 API](https://passion8.cc/api/pricing)',
  recharge: '¥7.3 = $1 额度（/api/status price 7.3）',
  pricingUrl: 'https://passion8.cc/api/pricing', statusUrl: 'https://passion8.cc/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
