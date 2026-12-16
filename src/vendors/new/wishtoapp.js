// 2026-12-14 (top100 batch) 码愿 WishToApp sub2api.wishtoapp.com: Sub2API public model plaza ($ / 1M, "YOUR PRICE" = 官方价 × 分组倍率, no ¥ view).
// Registration open (settings/public registration_enabled true, verified 2026-12-14).
// Media groups （生图/视频/seedance…), jailbreak groups （破甲/破限/无审查） and uncensored/abliterated SKUs excluded.
import { sub2apiUsdVendor } from '../_sub2api_usd.js';
const base = sub2apiUsdVendor('wishtoapp', 'https://sub2api.wishtoapp.com/api/v1/model-plaza');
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
