// 2026-12-13 (veridrop batch 2) ModuRelay ai.zhihengxiangyu.com: Sub2API public model plaza ($ / 1M, "YOUR PRICE" = 官方价 × 分组倍率, no ¥ view).
// Registration open (settings/public registration_enabled true, invitation_code_enabled false, verified 2026-12-13).
// Media groups （生图/视频/seedance…) and jailbreak groups （破甲/破限/无审查） excluded: Sub2API lists models per platform
// under every group, so media groups would add text rows they cannot serve (hubway precedent).
import { sub2apiUsdVendor } from '../_sub2api_usd.js';
const base = sub2apiUsdVendor('modurelay', 'https://ai.zhihengxiangyu.com/api/v1/model-plaza');
const EXCLUDE_GROUP = /生图|seedance|seedream|midjourney|banana|绘画|视频(?!验货)|破甲|破限|无审查|uncensored|nsfw/i;
export default {
  ...base,
  async run(ctx) {
    const r = await base.run(ctx);
    const rows = r.rows.filter(x => !EXCLUDE_GROUP.test(x.values[3]));
    return { ...r, rows, info: { excluded_group_rows: r.rows.length - rows.length } };
  },
};
