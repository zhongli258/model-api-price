// 2026-12-04 (linux.do daily) VelaMost velamost.com: New-API, quota_display_type USD → 模型广场 shows $ / 1M (no ¥ view)
// = base price × 分组倍率. One row per public group. Availability: public /api/perf-metrics.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'velamost', sym: '$',
  label: '[VelaMost](https://velamost.com/)',
  source: '[模型广场](https://velamost.com/pricing) · [公开 API](https://velamost.com/api/pricing)',
  recharge: '未找到公开比例（站内额度以美元显示）',
  pricingUrl: 'https://velamost.com/api/pricing', statusUrl: 'https://velamost.com/api/status',
  rule: '页面显示 $ / 1M（无 ¥ 视图）；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
