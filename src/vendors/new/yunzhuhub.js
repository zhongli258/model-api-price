// 2026-12-13 (veridrop batch 1) YunzhuHub www.yunzhuhub.com: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'yunzhuhub', sym: '$',
  label: '[YunzhuHub](https://www.yunzhuhub.com/)',
  source: '[模型广场](https://www.yunzhuhub.com/pricing) · [公开 API](https://www.yunzhuhub.com/api/pricing)',
  recharge: '¥1 = $1 额度（/api/status price 1）',
  pricingUrl: 'https://www.yunzhuhub.com/api/pricing', statusUrl: 'https://www.yunzhuhub.com/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
