import { newapiVendor } from './_newapi.js';
export default newapiVendor({ id: 'newcodex', base: 'https://cdn.newcodex.cn', sym: '$',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率（未选分组时卡片显示最低倍率组）' });
