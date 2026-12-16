// 2026-12-13 (veridrop batch 1) 卡皮巴拉API kapibala.asia: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'kapibala', sym: '$',
  label: '[卡皮巴拉API](https://kapibala.asia/)',
  source: '[模型广场](https://kapibala.asia/pricing) · [公开 API](https://kapibala.asia/api/pricing)',
  recharge: '¥0.3 = $1 额度（/api/status price 0.3）',
  pricingUrl: 'https://kapibala.asia/api/pricing', statusUrl: 'https://kapibala.asia/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
