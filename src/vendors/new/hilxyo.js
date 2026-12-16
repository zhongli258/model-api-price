// 2026-12-13 (veridrop batch 2) 哈基米API api.hilxyo.cn: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: none found (perf-metrics not public).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'hilxyo', sym: '$',
  label: '[哈基米API](https://api.hilxyo.cn/)',
  source: '[模型广场](https://api.hilxyo.cn/pricing) · [公开 API](https://api.hilxyo.cn/api/pricing)',
  recharge: '¥1 = $1 额度（/api/status price 1）',
  pricingUrl: 'https://api.hilxyo.cn/api/pricing', statusUrl: 'https://api.hilxyo.cn/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
