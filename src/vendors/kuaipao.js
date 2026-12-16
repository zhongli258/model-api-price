// 快跑: ¥ = 计费系数($/1M) × 分组倍率 × 站点自定义汇率 (0.4, /api/status custom_currency_exchange_rate)
import { newapiVendor } from './_newapi.js';
export default newapiVendor({ id: 'kuaipao', base: 'https://kuaipao.pro', sym: '¥',
  rule: '页面显示 ¥ / 1M Tokens（折合人民币 ON、币种 CNY 默认）；¥ = 计费系数 × 分组倍率 × 站点自定义汇率',
  factor: s => s.custom_currency_exchange_rate || 0.4 });
