// 2026-12-13 (veridrop batch 2) API-Paths apipaths.com: New-API, quota_display_type CNY → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: public /api/perf-metrics (health/conf.js NEWAPI).
// grok-4.7 has model_ratio 0 upstream → ¥0 rows filtered out (would corrupt 同模型最低).
import { newapiExt } from './_v10_newapi_ext.js';
const base = newapiExt({
  id: 'apipaths', sym: '¥',
  label: '[API-Paths](https://apipaths.com/)',
  source: '[模型广场](https://apipaths.com/pricing) · [公开 API](https://apipaths.com/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://apipaths.com/api/pricing', statusUrl: 'https://apipaths.com/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1）；价格 = 基础价 × 分组倍率 × 汇率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
export default {
  ...base,
  async run(ctx) {
    const r = await base.run(ctx);
    const rows = r.rows.filter(x => parseFloat(x.rawPrices[0]) > 0);
    return { ...r, rows, info: { ...r.info, zero_price_rows_dropped: r.rows.length - rows.length } };
  },
};
