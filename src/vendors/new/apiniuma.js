// 超稳 API / API牛马 (apiniuma.com): New-API. Page shows $ / 1M (no currency toggle) = model_ratio×2 × 分组倍率; default card = lowest-ratio group.
import { newapiX } from './_util.js';
export default newapiX({
  id: 'apiniuma', base: 'https://apiniuma.com', sym: '$',
  label: '[超稳 API（API牛马）](https://apiniuma.com/)',
  source: '[官网价格页](https://apiniuma.com/pricing) · [公开 API](https://apiniuma.com/api/pricing)',
  recharge: '官网首页 Pay-as-you-go 档原文「$1 from $1 credit」（$1 起充）；导航站 API搜称 10 美元额度实付 $9.9（非官网口径）。[官网](https://apiniuma.com/)',
  rule: '页面显示 $ / 1M（USD，无币种切换）；价格 = 基础价 × 分组倍率（未选分组时卡片显示最低倍率组）',
});
