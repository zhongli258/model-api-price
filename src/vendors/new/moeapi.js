// 2026-12-13 (veridrop batch 1) Moe API moeapi.cloud: New-API, quota_display_type CNY → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (register_enabled true).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'moeapi', sym: '¥',
  label: '[Moe API](https://moeapi.cloud/)',
  source: '[模型广场](https://moeapi.cloud/pricing) · [公开 API](https://moeapi.cloud/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://moeapi.cloud/api/pricing', statusUrl: 'https://moeapi.cloud/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1）；价格 = 基础价 × 分组倍率 × 汇率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
