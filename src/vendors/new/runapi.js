// 2026-12-13 (veridrop batch 2) Run API runapi.host: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: none found (perf-metrics not public).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'runapi', sym: '$',
  label: '[Run API](https://runapi.host/)',
  source: '[模型广场](https://runapi.host/pricing) · [公开 API](https://runapi.host/api/pricing)',
  recharge: '¥6.75 = $1 额度（/api/status price 6.75）',
  pricingUrl: 'https://runapi.host/api/pricing', statusUrl: 'https://runapi.host/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
