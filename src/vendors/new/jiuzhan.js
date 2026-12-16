// 2026-12-14 (top100 batch) 酒栈 API api.jiuzhan.top: New-API, quota_display_type CUSTOM → 模型广场 shows ¥ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-14).
// Media/jailbreak groups and uncensored/abliterated SKUs excluded in the run() wrapper below.
import { newapiExt } from './_v10_newapi_ext.js';
const base = newapiExt({
  id: 'jiuzhan', sym: '¥',
  label: '[酒栈 API](https://api.jiuzhan.top/)',
  source: '[模型广场](https://api.jiuzhan.top/pricing) · [公开 API](https://api.jiuzhan.top/api/pricing)',
  recharge: '未找到公开比例（站内额度以 ¥ 显示，custom 汇率设置 1）',
  pricingUrl: 'https://api.jiuzhan.top/api/pricing', statusUrl: 'https://api.jiuzhan.top/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CUSTOM，符号 ￥）；价格 = 基础价 × 分组倍率 × custom 汇率',
  factor: sd => sd.custom_currency_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CUSTOM') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
const EXCLUDE_GROUP = /生图|seedance|seedream|midjourney|banana|绘画|视频(?!验货)|破甲|破限|无审查|uncensored|nsfw/i;
const EXCLUDE_SKU = /uncensored|abliterated/i;
export default {
  ...base,
  async run(ctx) {
    const r = await base.run(ctx);
    const rows = r.rows.filter(x => !EXCLUDE_GROUP.test(x.values[3]) && !EXCLUDE_SKU.test(x.values[1]) && x.rawPrices[0] !== '0');
    return { ...r, rows, info: { ...(r.info || {}), excluded_group_rows: r.rows.length - rows.length } };
  },
};
