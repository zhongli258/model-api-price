// 2026-12-13 (veridrop batch 2) NexoToken www.nexotoken.net: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-13).
// Availability: none found (perf-metrics not public).
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'nexotoken', sym: '$',
  label: '[NexoToken](https://www.nexotoken.net/)',
  source: '[模型广场](https://www.nexotoken.net/pricing) · [公开 API](https://www.nexotoken.net/api/pricing)',
  recharge: '¥1 = $1 额度（/api/status price 1）',
  pricingUrl: 'https://www.nexotoken.net/api/pricing', statusUrl: 'https://www.nexotoken.net/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  groupsOf: (m, api) => (m.enable_groups || []).filter(g => g in (api.group_ratio || {}) && !/破甲|破限|无审查|uncensored/i.test(g)).map(g => ({ g, label: g, k: api.group_ratio[g] })),
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
