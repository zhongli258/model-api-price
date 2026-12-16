// 2026-12-04 (user-submitted) xfastapi xfastapi.ai: Sub2API 0.1.126 (custom), no model plaza. The price page /pricing (「模型价格一览」,
// PricingInfoView + ModelPriceMenu) needs a login; it shows per group 「你实付多少人民币」:
//   ¥ / 1M = 官方价($/token) × 1e6 × 分组倍率 ÷ balance_recharge_multiplier (payment/config: 1), toLocaleString max 2 decimals,
// next to the official $ price (≈¥ at official_usd_to_cny_rate 7, "仅供对比"). The ¥ 实付 number is used (user rule: ¥ when offered).
// Models per group = the platform's models in GET /api/v1/public/models/pricing (PUBLIC, live) whose id is in the group's display_models
// (else allowed_models); image models skipped; a display model without a public price shows 「暂无该模型的定价信息」 → no row.
// Only top-level input/output/cache-read are shown (no context tiers).
// The group list + 倍率 come from GET /api/v1/groups/available, which needs a login (account 注册账号 registered
// 2026-12-04, password in the user's vault). The Worker has no credentials, so GROUPS below is a SNAPSHOT (2026-12-04 JST) —
// re-read it with /workspace/work/relay5/xfastapi_snapshot.py (logs in with the vault password, prints the GROUPS literal).
// Group 「codex 可破甲分组」 = jailbreak group (desc 「可逆向（需自行找破甲方案）」) — kept as the page lists it.
import { getJSON, makeRow } from '../../lib/common.js';
import { whitelistFamily } from '../../lib/whitelist.js';
import { withRecharge } from './_v10_newapi_ext.js';

const SNAP = '2026-12-04';
const RECHARGE_MULT = 1; // payment/config balance_recharge_multiplier (2026-12-04)
const GROUPS = [
  { id: 20, name: 'fable 5 专用分组', platform: 'anthropic', rate: 2, models: ['claude-fable-5', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-fable-5-2'] },
  { id: 32, name: 'codex 可破甲分组', platform: 'openai', rate: 0.6, models: ['gpt-6-astra', 'gpt-5.6-sol', 'gpt-6.1-sol', 'gpt-6.2-astra', 'gpt-6.2-sol'] },
  { id: 27, name: 'claude max 高速分组 支持 opus5.5', platform: 'anthropic', rate: 1.5, models: ['claude-sonnet-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-opus-5-5'] },
  { id: 22, name: 'codex 6 高速稳定 pro 分组', platform: 'openai', rate: 0.4, models: ['gpt-5.6-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra'] },
  { id: 11, name: 'codex 纯血直连 支持 6.1 sol', platform: 'openai', rate: 0.2, models: ['gpt-5.6-sol', 'gpt-5.6', 'gpt-6-sol', 'gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6-astra'] },
  { id: 19, name: 'image2 专用 1K 2K 稳定生图', platform: 'openai', rate: 1, models: ['gpt-image-2'] },
];
const LABEL = '[xfastapi](https://xfastapi.ai/)';
const SOURCE = '[模型价格一览](https://xfastapi.ai/pricing)（需登录） · [公开官方价 API](https://xfastapi.ai/api/v1/public/models/pricing)';
const RECHARGE = '1:1（页面：「充值1 元 = $1 额度（1:1）」）';
const disp = v => (v == null ? null : Number((Math.round(v * 100 + 1e-9) / 100).toFixed(2))); // toLocaleString max 2 decimals

export default {
  id: 'xfastapi', url: 'https://xfastapi.ai/api/v1/public/models/pricing',
  async run({ today }) {
    const d = (await getJSON('https://xfastapi.ai/api/v1/public/models/pricing')).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const byPlat = new Map();
    for (const m of d) {
      if (!m.model_id || /image/i.test(m.model_id)) continue;
      if (!byPlat.has(m.platform)) byPlat.set(m.platform, new Map());
      byPlat.get(m.platform).set(m.model_id.toLowerCase(), m);
    }
    const rows = []; let skipped = 0; const noPrice = [];
    for (const g of GROUPS) {
      const pm = byPlat.get(g.platform) || new Map();
      for (const id of g.models) {
        if (/image/i.test(id)) continue;
        const m = pm.get(id.toLowerCase());
        if (!m) { noPrice.push(`${g.name}:${id}`); continue; }
        if (!whitelistFamily(m.model_id)) continue;
        const p = m.pricing || {};
        if (p.billing_mode !== 'token') { skipped++; continue; }
        const k = 1e6 * g.rate / RECHARGE_MULT;
        const cr = p.cache_read_price != null && p.cache_read_price > 0 ? disp(p.cache_read_price * k) : null;
        rows.push(withRecharge(makeRow('xfastapi', {
          sku: m.model_id, group: g.name, cond: `${g.name}；标准档`, sym: '¥',
          vals: [disp(p.input_price * k), disp(p.output_price * k), cr], today, label: LABEL, source: SOURCE,
          note: `页面「你实付多少人民币」¥ / 1M = 官方价 × 分组倍率（${g.name} ${g.rate}x）÷ 充值倍率 ${RECHARGE_MULT}；官方价实时（公开 API），分组与倍率为登录后快照 ${SNAP}`,
        }), RECHARGE));
      }
    }
    return { rows, skipped, info: { groups_snapshot: SNAP, display_models_without_price: noPrice } };
  },
};
