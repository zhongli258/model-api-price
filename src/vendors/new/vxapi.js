// 2026-12-13 (veridrop batch 1) Vx API la-api.vxvxvx.top: New-API, quota_display_type CNY → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'vxapi', sym: '¥',
  label: '[Vx API](https://la-api.vxvxvx.top/)',
  source: '[模型广场](https://la-api.vxvxvx.top/pricing) · [公开 API](https://la-api.vxvxvx.top/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://la-api.vxvxvx.top/api/pricing', statusUrl: 'https://la-api.vxvxvx.top/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1）；价格 = 基础价 × 分组倍率 × 汇率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
