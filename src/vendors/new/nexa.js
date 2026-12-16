// NEXA / NexaVlinks聚合 (Sub2API fork). Public model market https://www.nexavlinks.com/modelsmarket (no login) loads
//   GET /api/v1/channels/catalog?available_only=true  -> data[{name (channel), platforms[{platform, groups[{id,name,effective_token_rate,
//       rate_multiplier, peak_*, is_exclusive, context_pricing{model:[tiers]}}], supported_models[{name, pricing{billing_mode,
//       input_price, output_price, cache_read_price (USD per token), intervals}}]}]}]
// Page price (catalogBuilder.js): ◈ per 1M = price × 1e6 × group rate, rate = effective_token_rate ?? rate_multiplier; a group's
// context_pricing[model] (when present) overrides the model pricing and becomes its tiers. ◈ = NEX (site currency_name/currency_symbol).
// NEX → money: not published on any public page (balance_recharge_multiplier is only in the logged-in /payment/config). The source list
// (linux.do post) says "1 元 = 1 刀/积分，1 元起充 … 实付 ¥ / 百万 tokens", so ◈ values are shown as ¥ 1:1 and the note says so.
// One row per (model, public group). Models with no price in a group ("Pricing unavailable" on the page) are skipped.
import { getJSON, makeRow } from '../../lib/common.js';
import { sub2apiTiers, isTokenPricing, peakNote } from '../../lib/sub2api.js';
import { whitelistFamily } from '../../lib/whitelist.js';

const ID = 'nexa';
const URL = 'https://www.nexavlinks.com/api/v1/channels/catalog?available_only=true';
const LABEL = '[NEXA（NexaVlinks聚合）](https://www.nexavlinks.com/)';
const SOURCE = '[模型市场](https://www.nexavlinks.com/modelsmarket) · [公开 API](https://www.nexavlinks.com/api/v1/channels/catalog?available_only=true)';
const RECHARGE = '站内额度单位 NEX（◈）；官网公开页未写充值比例（钱包需登录）。清单引 linux.do 帖：1 元 = 1 刀/积分，1 元起充，「实付 ¥ / 百万 tokens」';
const SYM = '¥';
const NEX_TO_CNY = 1;

const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

export default {
  id: ID, url: URL,
  async run({ today }) {
    const d = (await getJSON(URL)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const rows = []; const seen = new Set(); let skipped = 0, filtered = 0, exclusive = 0;
    for (const ch of d) {
      for (const pl of ch.platforms || []) {
        for (const m of pl.supported_models || []) {
          if (!whitelistFamily(m.name)) { filtered++; continue; }
          for (const g of pl.groups || []) {
            if (g.is_exclusive) { exclusive++; continue; }
            const key = `${m.name.toLowerCase()}|${g.id}`; if (seen.has(key)) continue;
            if (g.per_request_price != null) { skipped++; continue; }
            const q = g.context_pricing && g.context_pricing[m.name];
            const p = m.pricing && q && q.length ? { ...m.pricing, ...q[0], intervals: q } : m.pricing;
            if (!isTokenPricing(p)) { skipped++; continue; }
            seen.add(key);
            const rate = num(g.effective_token_rate) ?? num(g.rate_multiplier) ?? 1;
            const gname = clean(g.name), cname = clean(ch.name);
            for (const t of sub2apiTiers(p)) {
              const f = v => (v == null ? null : v * 1e6 * rate * NEX_TO_CNY);
              const row = makeRow(ID, {
                sku: m.name, group: gname, cond: `${gname}；${t.label}`, sym: SYM, vals: [f(t.in), f(t.out), f(t.cr)], today,
                note: `页面显示 ◈（NEX）/ 1M = 官方价 × 分组倍率（本组 ×${rate}${peakNote(g)}${cname !== gname ? `，渠道 ${cname}` : ''}）；` +
                  `按清单所引 linux.do 帖「1 元 = 1 积分」以 ¥ 显示（◈1 = ¥1，官网未公开充值比例）`,
                label: LABEL, source: SOURCE,
              });
              row.values[10] = RECHARGE;
              rows.push(row);
            }
          }
        }
      }
    }
    return { rows, skipped, info: { filtered_out_by_whitelist: filtered, exclusive_group_offers_skipped: exclusive, channels: d.length } };
  },
};
