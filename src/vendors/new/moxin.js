// 2026-12-14 (top100 batch) 墨信AI www.moxin.plus: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-14).
// Media/jailbreak groups and uncensored/abliterated SKUs excluded in the run() wrapper below.
import { newapiExt } from './_v10_newapi_ext.js';
const base = newapiExt({
  id: 'moxin', sym: '$',
  label: '[墨信AI](https://www.moxin.plus/)',
  source: '[模型广场](https://www.moxin.plus/pricing) · [公开 API](https://www.moxin.plus/api/pricing)',
  recharge: '¥0.5 = $1 额度（/api/status price 0.5）',
  pricingUrl: 'https://www.moxin.plus/api/pricing', statusUrl: 'https://www.moxin.plus/api/status',
  rule: '页面显示 $ / 1M；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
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
