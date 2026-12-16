// 2026-12-13 (veridrop batch 2) Nebula API apinebula.ai: New-API, quota_display_type CNY → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: none found (perf-metrics not public).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'apinebula', sym: '¥',
  label: '[Nebula API](https://apinebula.ai/)',
  source: '[模型广场](https://apinebula.ai/pricing) · [公开 API](https://apinebula.ai/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://apinebula.ai/api/pricing', statusUrl: 'https://apinebula.ai/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1）；价格 = 基础价 × 分组倍率 × 汇率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
