// IKunCode (New-API, quota_display_type CNY, usd_exchange_rate 1): page shows ¥ / 1M = 基础价 × 分组倍率 × usd_exchange_rate.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'ikuncode', sym: '¥',
  label: '[IKunCode](https://api.ikuncode.cc/)',
  source: '[价格页](https://api.ikuncode.cc/pricing) · [公开 API](https://api.ikuncode.cc/api/pricing)',
  recharge: '未找到公开比例',
  pricingUrl: 'https://api.ikuncode.cc/api/pricing', statusUrl: 'https://api.ikuncode.cc/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => { if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type); },
});
