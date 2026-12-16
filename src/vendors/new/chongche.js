// 2026-12-02 (user-submitted) 崇澈 ChongChe API chongcheapi.com: New-API rc.47, quota_display_type CNY, usd_exchange_rate 1 →
// the 模型广场 shows ¥ / 1M = base price × 分组倍率 × 1 (no $ view). One row per public group (enable_groups ∩ group_ratio).
// Per-call / image models skipped. Groups kept as the page lists them, incl. 「破甲分组」 (jailbreak; desc 禁止做违法…) and
// 「测试分组」 (100×). Availability: public /api/perf-metrics (health/conf.js NEWAPI).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'chongche', sym: '¥',
  label: '[崇澈 ChongChe API](https://chongcheapi.com/)',
  source: '[模型广场](https://chongcheapi.com/pricing) · [公开 API](https://chongcheapi.com/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://chongcheapi.com/api/pricing', statusUrl: 'https://chongcheapi.com/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1，无 $ 视图）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
