// relay.fast: /pricing.json (New-API shape + routing_sources). The pricing page's "Our price, from" = official price × the lowest
// price_ratio among active routing sources listing the model. Here: one row per active routing source (like per-group rows),
// price = 官方价 (billing_expr tiers or model_ratio×2) × price_multiplier of that source. $ / 1M.
import { newapiExt } from './_v10_newapi_ext.js';

export default newapiExt({
  id: 'relayfast', sym: '$',
  label: '[relay.fast](https://relay.fast/)',
  source: '[价格页](https://relay.fast/pricing) · [pricing.json](https://relay.fast/pricing.json)',
  recharge: '未找到公开比例（无订阅，按量付费）',
  pricingUrl: 'https://relay.fast/pricing.json',
  rule: '页面显示 $ / 1M（官方价 × 路由来源折扣，页面“from”为各来源最低价）；价格 = 官方价 × 来源价格倍率',
  groupsOf: (m, api) => {
    const out = [];
    for (const s of api.routing_sources || []) {
      if (s.status !== 'active') continue;
      for (const d of s.model_discounts || []) {
        if (d.model !== m.model_name) continue;
        const x = Number(d.price_multiplier ?? d.price_ratio);
        if (!(x > 0)) continue;
        out.push({ g: s.tier, label: s.label, condGroup: `${s.label}（${s.tier}）${d.default ? '，默认来源' : ''}`, k: x,
          ratioText: `${s.label} ×${+x.toFixed(6)}${d.served_by_model ? `，实际由 ${d.served_by_model} 提供` : ''}` });
      }
    }
    return out;
  },
});
