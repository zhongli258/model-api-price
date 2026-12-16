// 2026-12-04 (user-submitted) NikoAPI nikoapi.xyz: New-API (new default frontend, 2026.11.29), quota_display_type CNY,
// usd_exchange_rate 1 → the 模型广场 (/pricing, public, requireAuth false) shows ¥ / 1M = base price × 分组倍率 × 1 (no $ view).
// UI follows the browser language (i18next localStorage → navigator). One row per public group (enable_groups ∩ group_ratio).
// Per-call / image / video models skipped. Groups kept as the page lists them, incl. 「cyber」(desc 无审查，禁止渗透和红线).
// Availability: public /api/perf-metrics?model=&hours= (per group; register in health/conf.js NEWAPI — see out/1204_user5_snippets.md).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'nikoapi', sym: '¥',
  label: '[NikoAPI](https://nikoapi.xyz/)',
  source: '[模型广场](https://nikoapi.xyz/pricing) · [公开 API](https://nikoapi.xyz/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://nikoapi.xyz/api/pricing', statusUrl: 'https://nikoapi.xyz/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1，无 $ 视图）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
