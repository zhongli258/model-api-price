import { newapiVendor } from './_newapi.js';
export default newapiVendor({ id: 't91', base: 'https://api.91token.com', sym: '¥',
  rule: '页面显示 ¥ / 1M（CNY / 1M tokens）；价格 = 基础价 × 分组倍率', factor: s => s.usd_exchange_rate || 1 });
