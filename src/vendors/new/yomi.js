// Yomi API (New-API, quota_display_type USD): page shows $ / 1M = 基础价 × 分组倍率 (线路). One row per public group.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'yomi', sym: '$',
  label: '[Yomi API](https://yomiapi.com/)',
  source: '[模型广场](https://yomiapi.com/en/models.html) · [公开 API](https://yomiapi.com/api/pricing)',
  recharge: '未找到公开比例（第三方比价站称 ¥6.95/$1，非官网口径，未采信）',
  pricingUrl: 'https://yomiapi.com/api/pricing', statusUrl: 'https://yomiapi.com/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组（线路）倍率',
  checkStatus: sd => { if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type); },
});
