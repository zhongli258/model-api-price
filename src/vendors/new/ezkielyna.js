// 2026-12-14 (top100 batch) Ezkielyna API api.ezkielyna.store: New-API, quota_display_type USD → 模型广场 shows $ / 1M
// = base price × 分组倍率. One row per public group. Registration open (verified 2026-12-14).
// Media/jailbreak groups and uncensored/abliterated SKUs excluded in the run() wrapper below.
import { newapiExt } from './_v10_newapi_ext.js';
const base = newapiExt({
  id: 'ezkielyna', sym: '$',
  label: '[Ezkielyna API](https://api.ezkielyna.store/)',
  source: '[模型广场](https://api.ezkielyna.store/pricing) · [公开 API](https://api.ezkielyna.store/api/pricing)',
  recharge: '未找到公开比例（/api/status price 字段异常，未采用）',
  pricingUrl: 'https://api.ezkielyna.store/api/pricing', statusUrl: 'https://api.ezkielyna.store/api/status',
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
