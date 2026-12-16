// 2026-12-13 (veridrop batch 1) aruhub API aruhub.com: New-API, quota_display_type CUSTOM → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'aruhub', sym: '¥',
  label: '[aruhub API](https://aruhub.com/)',
  source: '[模型广场](https://aruhub.com/pricing) · [公开 API](https://aruhub.com/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，自定义符号 CNY，汇率 1）',
  pricingUrl: 'https://aruhub.com/api/pricing', statusUrl: 'https://aruhub.com/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CUSTOM，符号 CNY，汇率 1）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.custom_currency_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CUSTOM') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
