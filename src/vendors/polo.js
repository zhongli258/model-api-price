// PoloAPI: ¥ (custom currency ¥, rate 1) = model_ratio×2 × 分组倍率; the page's default card shows the lowest-ratio group.
import { newapiVendor } from './_newapi.js';
export default newapiVendor({ id: 'polo', base: 'https://poloai.top', sym: '¥', mode: 'lowest-group',
  rule: '页面显示 ¥ / 1M（quota_display_type=CUSTOM，符号¥）；价格 = 基础价 × 分组倍率，默认卡片取最低倍率组',
  factor: s => s.custom_currency_exchange_rate || 1 });
