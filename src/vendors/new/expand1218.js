// 2026-12-18 user-submitted accounts batch: altmancode (Sub2API, 奥特曼AI, payment_enabled=false
// publicly, top-up entry unconfirmed — onboarded per user instruction, prices from public
// model-plaza) + ai-pixel (New-API market-type, 344 groups, onboarded per user instruction).
import { newapiExt } from './_v10_newapi_ext.js';
import { sub2apiUsdVendor } from '../_sub2api_usd.js';

const EXCLUDE_GROUP = /生图|seedance|seedream|midjourney|banana|绘画|视频(?!验货)|nsfw/i;
function wrap(base) {
  return {
    ...base,
    async run(ctx) {
      const r = await base.run(ctx);
      const rows = r.rows.filter(x => !EXCLUDE_GROUP.test(x.values[3]) && x.rawPrices[0] !== '0');
      return { ...r, rows, info: { ...(r.info || {}), excluded_group_rows: r.rows.length - rows.length } };
    },
  };
}

// [id, domain, display name, platform 0=New-API 1=Sub2API, quota_display_type, symbol, recharge note]
const CONF = [["altmancode", "altmancode.com", "奥特曼AI", 1, "", "$", "未找到公开比例（页面按 $ 显示；站内支付未开启，充值入口待登录确认）"], ["aipixel", "cn.ai-pixel.online", "Pixel API", 0, "CNY", "¥", "未找到公开比例（站内额度以人民币显示，汇率设置 1）"]];

export const EXPAND1218_NAMES = Object.fromEntries(CONF.map(c => [c[0], c[2]]));
export const EXPAND1218 = CONF.map(([id, domain, name, platform, disp, sym, recharge]) => {
  if (platform === 1) return wrap(sub2apiUsdVendor(id, `https://${domain}/api/v1/model-plaza`, `[${name}](https://${domain}/)`));
  const factor = disp === 'CNY' ? (sd => sd.usd_exchange_rate || 1)
    : disp === 'CUSTOM' ? (sd => sd.custom_currency_exchange_rate || 1) : undefined;
  const rule = disp === 'CNY' ? '页面显示 ¥ / 1M（quota_display_type=CNY）；价格 = 基础价 × 分组倍率 × 汇率'
    : disp === 'CUSTOM' ? `页面显示 ${sym} / 1M（quota_display_type=CUSTOM）；价格 = 基础价 × 分组倍率 × custom 汇率`
    : '页面显示 $ / 1M；价格 = 基础价 × 分组倍率';
  return wrap(newapiExt({
    id, sym,
    label: `[${name}](https://${domain}/)`,
    source: `[模型广场](https://${domain}/pricing) · [公开 API](https://${domain}/api/pricing)`,
    recharge,
    pricingUrl: `https://${domain}/api/pricing`, statusUrl: `https://${domain}/api/status`,
    rule, factor,
    checkStatus: sd => {
      if (sd.quota_display_type && sd.quota_display_type !== disp) throw new Error('display type changed: ' + sd.quota_display_type);
    },
  }));
});
