// Sidrune AI 简中站 (Sub2API fork). Public JSON behind /model-plaza (no login): GET /api/v1/model-plaza/public
//   -> { recharge_multiplier, billing_notice, groups[{id,name,rate_multiplier,promo_active,promo_rate_multiplier,...}],
//        pricing[{name, billing_mode, group_ids, input_price, output_price, cache_read_price (USD per token), intervals, fast_multiplier,
//                 reasoning_effort_multipliers, time_pricing}] }
// Page: base price in $ / 1M (官方价) + per-group multiplier "×N (1 USD = N CNY)"; notice: 本站充值倍率为 R 倍率，即1人民币=R美元额度，
// 分组倍率即为该分组模型的实际汇率（人民币/美元）. Group rate as the page computes it (promo-rate.js): promo_active ? promo_rate_multiplier : rate_multiplier.
// Row value (¥ per 1M actually paid) = 官方价$ × 分组倍率 ÷ R  (R = recharge_multiplier, currently 1 → numerically = $ credits consumed).
// One row per (model, public group); pricing entries of other channels for the same model/group are de-duplicated (first wins).
import { getJSON, makeRow } from '../../lib/common.js';
import { sub2apiTiers, isTokenPricing } from '../../lib/sub2api.js';
import { whitelistFamily } from '../../lib/whitelist.js';

const ID = 'sidrune';
const URL = 'https://cn.sidrune.ai/api/v1/model-plaza/public';
const LABEL = '[Sidrune AI](https://cn.sidrune.ai/)';
const SOURCE = '[模型广场](https://cn.sidrune.ai/model-plaza) · [公开 API](https://cn.sidrune.ai/api/v1/model-plaza/public)';
const SYM = '$'; // v15: the page shows only the $ / 1M official price per model and a ratio per group (never a ¥ per-group price)

const groupRate = g => {
  const ok = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  return g.promo_active === true && ok(g.promo_rate_multiplier) ? g.promo_rate_multiplier : ok(g.rate_multiplier) ? g.rate_multiplier : 1;
};

function extraNote(p) {
  const parts = [];
  if (p.fast_multiplier != null && p.fast_multiplier !== 1) parts.push(`Fast ×${p.fast_multiplier}`);
  if (p.flex_multiplier != null && p.flex_multiplier !== 1) parts.push(`Flex ×${p.flex_multiplier}`);
  for (const [k, v] of Object.entries(p.reasoning_effort_multipliers || {})) if (v != null && v !== 1) parts.push(`推理强度 ${k} ×${v}`);
  const tp = p.time_pricing;
  if (tp && Array.isArray(tp.periods)) {
    const per = tp.periods.filter(x => x.multiplier != null && x.multiplier !== 1)
      .map(x => `${String(x.start_time).slice(0, 5)}–${String(x.end_time).slice(0, 5)} ×${x.multiplier}`);
    if (per.length) parts.push(`时段计价（${tp.timezone || ''}${tp.weekdays_only ? '，仅工作日' : ''}）${per.join('、')}，表中为基础时段价`);
  }
  return parts.length ? '；' + parts.join('；') : '';
}

export default {
  id: ID, url: URL,
  async run({ today }) {
    const d = (await getJSON(URL)).data;
    if (!d || !Array.isArray(d.groups) || !Array.isArray(d.pricing)) throw new Error('unexpected response shape');
    const R = typeof d.recharge_multiplier === 'number' && d.recharge_multiplier > 0 ? d.recharge_multiplier : 1;
    const recharge = `本站充值倍率 ${R}：1人民币 = ${R}美元额度；分组倍率即该分组实际汇率（人民币/美元）。[计费说明](https://cn.sidrune.ai/model-plaza)`;
    const groups = new Map(d.groups.map(g => [g.id, g]));
    const rows = []; const seen = new Set(); let skipped = 0, filtered = 0;
    for (const p of d.pricing) {
      if (!whitelistFamily(p.name)) { filtered++; continue; }
      if (!isTokenPricing(p)) { skipped++; continue; }
      const tiers = sub2apiTiers(p);
      const extra = extraNote(p);
      for (const gid of p.group_ids || []) {
        const g = groups.get(gid); if (!g) continue;
        const key = `${p.name.toLowerCase()}|${gid}`; if (seen.has(key)) continue; seen.add(key);
        const k = groupRate(g);
        const gname = String(g.name).trim();
        for (const t of tiers) {
          const f = v => (v == null ? null : v * 1e6);
          const row = makeRow(ID, {
            sku: p.name, group: gname, cond: `${gname}；${t.label}`, sym: SYM, vals: [f(t.in), f(t.out), f(t.cr)], today,
            note: `页面显示官方价 $ / 1M（各分组相同）+ 分组倍率 ×${k}${g.promo_active ? '（限时优惠倍率）' : ''}（1 USD = ${k} CNY）；` +
              `实付约 ¥${Number((f(t.in) * k / R).toPrecision(6))}/1M 输入（= $ × 分组倍率 ÷ 充值倍率 ${R}，页面未直接显示）${p.channel_name ? `；渠道 ${p.channel_name}` : ''}${extra}`,
            label: LABEL, source: SOURCE,
          });
          row.values[10] = recharge;
          rows.push(row);
        }
      }
    }
    return { rows, skipped, info: { filtered_out_by_whitelist: filtered, recharge_multiplier: R, groups: d.groups.length } };
  },
};
