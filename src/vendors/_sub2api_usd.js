// Shared runner for Sub2API sites whose model plaza shows "YOUR PRICE = 官方价 × 分组倍率" in $ (破晓 / 华龙 / SevenAI).
// 2026-12-18 pricing-field patrol triage: effective-rate overrides (pricing_is_final, model/pricing
// rate_multiplier), promo discounts, CNY display calibers and peak-window rows verified per fork.
import { getJSON, makeRow } from '../lib/common.js';
import { sub2apiTiers, isTokenPricing, peakNote } from '../lib/sub2api.js';

/** [{mult, text, pricing?}] for time_pricing periods: multiplier ≠ 1, or period carries its own
 *  pricing (6901: multiplier=1 but period.pricing is 2× base — peak row uses period.pricing). */
export function timePeaks(tp) {
  if (!tp || !Array.isArray(tp.periods)) return [];
  const by = new Map();
  for (const x of tp.periods) {
    const own = x.pricing && x.pricing.input_price != null ? x.pricing : (x.prices && x.prices.input_price != null ? x.prices : null);
    if (!own && (x.multiplier == null || x.multiplier === 1)) continue;
    const w = `${String(x.start_time).slice(0, 5)}–${String(x.end_time).slice(0, 5)}`;
    const key = own ? 'own:' + own.input_price : 'mult:' + x.multiplier;
    if (!by.has(key)) by.set(key, { mult: own ? 1 : x.multiplier, pricing: own, ws: [] });
    by.get(key).ws.push(w);
  }
  const tz = tp.timezone === 'Asia/Shanghai' ? '北京时间' : (tp.timezone || 'UTC');
  const holiday = Array.isArray(tp.off_peak_dates) && tp.off_peak_dates.length || tp.china_holidays_off_peak ? '，法定节假日除外' : '';
  return [...by.values()].map(({ mult, pricing, ws }) => ({
    mult, pricing,
    text: `${tz} ${tp.weekdays_only ? '工作日 ' : ''}${ws.join('、')}${holiday}`,
  }));
}

/** Effective rate + symbol for one group/model. Returns {rate, sym, note, extra} or null when unpriceable. */
function effectiveRate(g, m, p) {
  // cuai fork: no rate_multiplier, pricing already = official × display_ratio / 7.3, visitor ¥ = pricing×7.3
  if (typeof g.rate_multiplier !== 'number' && typeof g.display_ratio === 'number') {
    return { rate: 7.3, sym: '¥', note: '页面显示 ¥ / 1M tokens（pricing 已含分组倍率，×7.3 换算）' };
  }
  // 2027-01-02 patrol: model display_rate_multiplier (xkzil) replaces the group rate for that
  // model — plaza formula user_rate_multiplier ?? model.display_rate_multiplier ?? group rate
  // (visitor has no user rate; the field is absent logged-out). Model-level display rate wins
  // over the other forks' group/pricing rate overrides; pricing_is_final still means final.
  const displayRate = typeof m.display_rate_multiplier === 'number' && m.display_rate_multiplier > 0
    ? m.display_rate_multiplier : null;
  let rate = m.pricing_is_final ? 1
    : (displayRate ?? (typeof m.group_rate_multiplier === 'number' ? m.group_rate_multiplier
      : (typeof p.rate_multiplier === 'number' && p.rate_multiplier > 0 ? p.rate_multiplier : g.rate_multiplier)));
  if (typeof rate !== 'number') return null;
  const extra = [];
  if (displayRate != null && !m.pricing_is_final) extra.push(`模型展示倍率 ${displayRate}x（分组 ${g.rate_multiplier}x）`);
  if (g.promo_active && g.promo_discount_enabled && typeof g.promo_discount_rate === 'number') {
    rate = Math.round(rate * g.promo_discount_rate * 1000) / 1000;
  }
  // 2027-01-02 patrol: group promotion (xishuapi) — visitor rate = base rate × promotion.multiplier,
  // but only while active. Frontend useGroupPromotions keeps a promotion only when
  // Date.parse(promotion.ends_at ?? group.pricing_refresh_at) > now and multiplier > 0, and strips
  // it otherwise; mirror that exactly so an expired-but-present field (and a vanished one) never
  // multiplies. Fe() in the plaza bundle: Number((base × multiplier).toPrecision(12)).
  const promo = g.promotion;
  if (promo && typeof promo.multiplier === 'number' && promo.multiplier > 0
    && Date.parse(promo.ends_at ?? g.pricing_refresh_at ?? '') > Date.now()) {
    rate = Number((rate * promo.multiplier).toPrecision(12));
    extra.push(`活动倍率 ×${promo.multiplier}（至 ${promo.ends_at ?? g.pricing_refresh_at}）`);
  }
  // CNY display calibers: turtle multiplies by display_usd_rate; model-level currency fields are ¥ base prices
  if (g.display_currency === 'CNY') {
    return { rate: rate * (g.display_usd_rate || 1), sym: '¥', extra, note: `页面显示 ¥ / 1M tokens；YOUR PRICE = 官方价 × 分组倍率 × ${g.display_usd_rate || 1}（本组 ${g.rate_multiplier}x）` };
  }
  const cur = m.price_currency || m.currency || p.price_currency || (m.pricing_rules && m.pricing_rules.currency);
  if (cur === 'CNY') {
    return { rate, sym: '¥', extra, note: `页面显示 ¥ / 1M tokens；YOUR PRICE = 官方价 × 分组倍率（本组 ${g.rate_multiplier}x）` };
  }
  return { rate, sym: '$', extra, note: null };
}

export function sub2apiUsdVendor(id, url, label) {
  return {
    id, url,
    async run({ today }) {
      const d = (await getJSON(url)).data;
      if (!d || !Array.isArray(d.groups)) throw new Error('unexpected response shape');
      const rows = []; let skipped = 0;
      for (const g of d.groups) {
        for (const m of g.models || []) {
          const p = m.pricing || {};
          if (!isTokenPricing(p)) { skipped++; continue; }
          const eff = effectiveRate(g, m, p);
          if (!eff) { skipped++; continue; }
          const rate = eff.rate;
          // v15: per-model time_pricing (峰谷计费, e.g. deepseek weekdays 09–12 / 14–18 ×2): the page lists the peak rows
          // separately ("Weekdays09:00–12:00", RATE = 分组倍率 × 时段倍数) — emit one 高峰 row per distinct multiplier.
          // pricing-level time_pricing is the fallback location on some forks (fufei/viapi).
          let peaks = timePeaks(m.time_pricing || p.time_pricing);
          // 2026-12-29: model peak_pricing (xingqiaoapi DeepSeek fork): plaza lists off-peak and
          // peak rows separately, peak row pricing = peak_pricing (2x base) x rate, current-price
          // badge on the active period — emit the peak row like a time_pricing own-pricing peak.
          if (!peaks.length && m.peak_pricing && isTokenPricing(m.peak_pricing) && m.peak_pricing.input_price != null) {
            const sch = g.deepseek_peak_schedule;
            const ws = sch && Array.isArray(sch.periods) ? sch.periods.map(x => `${x.start}–${x.end}`).join('、') : '';
            const wd = sch && Array.isArray(sch.weekdays) && sch.weekdays.length && sch.weekdays.length < 7 ? '工作日 ' : '';
            peaks = [{ mult: 1, pricing: m.peak_pricing, text: `北京时间 ${wd}${ws}`.trim() }];
          }
          // peak_windows + peak_multiplier (cloudzone): peak row = pricing × rate × peak_multiplier
          if (!peaks.length && typeof m.peak_multiplier === 'number' && m.peak_multiplier > 1 && Array.isArray(g.peak_windows)) {
            const w = g.peak_windows.find(x => !Array.isArray(x.models) || x.models.some(pat =>
              pat.endsWith('*') ? m.name.startsWith(pat.slice(0, -1)) : pat === m.name));
            if (w) peaks = [{ mult: m.peak_multiplier, pricing: null, text: `北京时间 ${w.start}–${w.end}` }];
          }
          for (const t of sub2apiTiers(p)) {
            for (const pk of [null, ...peaks]) {
              const k = rate * (pk ? pk.mult : 1);
              const tier = pk && pk.pricing
                ? { in: pk.pricing.input_price, out: pk.pricing.output_price, cr: pk.pricing.cache_read_price }
                : t;
              const f = v => (v == null ? null : v * 1e6 * k);
              rows.push(makeRow(id, {
                label,
                sku: m.name, group: g.name, cond: `${g.name}；${t.label}${pk ? `；高峰（${pk.text}）` : (peaks.length ? '；平时（非高峰时段）' : '')}`,
                sym: eff.sym, vals: [f(tier.in), f(tier.out), f(tier.cr)], today,
                note: (eff.note || `页面显示 $ / 1M tokens；YOUR PRICE = 官方价 × 分组倍率（本组 ${g.rate_multiplier}x${pk ? (pk.pricing ? '，高峰价 peak_pricing' : `，高峰时段 ×${pk.mult} → ${Number(k.toPrecision(6))}x`) : ''}${peakNote(g)}）`)
                  + (eff.extra && eff.extra.length ? `；${eff.extra.join('；')}` : ''),
              }));
            }
          }
        }
      }
      return { rows, skipped };
    },
  };
}
