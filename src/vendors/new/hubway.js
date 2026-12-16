// 2026-12-04 (user-submitted) HUBWAY hubway.cc: Sub2API 0.2.22-hubway, public model plaza (model_plaza_require_auth false)
// → $ / 1M 「实付价格」 = 官方价 × 分组倍率 (no ¥ view). Plaza note: 「充值比例1：10 1R到账10刀，页面的价格再除10」 → numbers kept as the
// page shows them ($); the 1:10 recharge goes in 充值比例 (meta.js). Registration open (qq.com e-mail only + Turnstile).
// Excluded (judgement): the seedance-* groups (生图破禁 / mini视频 / 主推视频 / 视频破禁18+). Their descriptions say they serve only
// seedance/seedream image/video models; the plaza still lists the openai platform's GPT models under them (Sub2API lists models per
// platform), which would add GPT rows at 1×–9× that the group cannot serve. The GLM groups list the kimi platform models
// (kimi-k3-1 / kimi-k3.1-pro) the same way — kept, as the page shows them (same ratio as the Kimi groups).
// Availability: channel monitor v1 (active probes) behind login → none.
import { sub2apiUsdVendor } from '../_sub2api_usd.js';
const base = sub2apiUsdVendor('hubway', 'https://hubway.cc/api/v1/model-plaza');
const EXCLUDE_GROUP = /seedance|seedream|视频|生图/i;
export default {
  ...base,
  async run(ctx) {
    const r = await base.run(ctx);
    const rows = r.rows.filter(x => !EXCLUDE_GROUP.test(x.values[3]));
    return { ...r, rows, info: { excluded_media_group_rows: r.rows.length - rows.length } };
  },
};
