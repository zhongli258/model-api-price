import { newapiVendor } from './_newapi.js';
export default newapiVendor({ id: 'zerocat', base: 'https://zero.cat', sym: '¥',
  rule: '页面显示 ¥ / 1M；价格 = 基础价 × 分组倍率', factor: s => s.usd_exchange_rate || 1 });
