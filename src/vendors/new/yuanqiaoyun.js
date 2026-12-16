// 2026-12-13 (veridrop batch 1) 远桥云 API yuanqiaoyun.com: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'yuanqiaoyun', sym: '$',
  label: '[远桥云 API](https://yuanqiaoyun.com/)',
  source: '[模型广场](https://yuanqiaoyun.com/pricing) · [公开 API](https://yuanqiaoyun.com/api/pricing)',
  recharge: '¥1 = $1 额度（/api/status price 1）',
  pricingUrl: 'https://yuanqiaoyun.com/api/pricing', statusUrl: 'https://yuanqiaoyun.com/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
