// 2026-12-03 (linux.do daily) Routek routek.ai: New-API, quota_display_type USD → 模型广场 shows $ / 1M = base price × 分组倍率 (no ¥ view). One row per public group.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'routek', sym: '$',
  label: '[Routek](https://routek.ai/)',
  source: '[模型广场](https://routek.ai/pricing) · [公开 API](https://routek.ai/api/pricing)',
  recharge: '未找到公开比例（充值页需登录）',
  pricingUrl: 'https://routek.ai/api/pricing', statusUrl: 'https://routek.ai/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
