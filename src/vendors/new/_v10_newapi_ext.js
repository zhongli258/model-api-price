// v10 helper (own file; does not touch shared libs): New-API style runner with explicit label/source/recharge,
// whitelist pre-filter, per-model group-ratio overrides and extra context tiers.
import { getJSON, makeRow } from '../../lib/common.js';
import { newapiTiers, modelGroupRatio, resolvePricing, adjustCacheTiers, groupRatioMap } from '../../lib/newapi.js';
import { whitelistFamily } from '../../lib/whitelist.js';

/** stamp the 充值比例 column (values[10]); makeRow only reads it from meta.js, which lacks new vendors */
export function withRecharge(row, recharge) { row.values[10] = recharge; return row; }

/**
 * opts:
 *  id, label, source, recharge, sym, rule (note prefix)
 *  pricingUrl, statusUrl (optional)
 *  factor(status) -> currency factor after group ratio (default 1)
 *  groupsOf(m, api) -> [{g, label, k, extra}] (default: enable_groups ∩ group_ratio, k = group_ratio[g])
 *  tiersOf(m, api, baseTiers) -> [{label,in,out,cr}] (default: memoized newapiTiers)
 *  noteOf(m, g, api) -> extra note text
 *  mode: 'per-group' (default) | 'lowest-group' (one row per model+tier, cheapest group; CPU fallback)
 *  checkStatus(sd) -> throws when the status does not match the assumed rule
 *  round(v) -> display rounding applied to each final price (v16, e.g. APIYI CNY view toFixed(3))
 */
export function newapiExt(opts) {
  const { id, label, source, recharge, sym, rule, pricingUrl, statusUrl } = opts;
  const factor = opts.factor || (() => 1);
  return {
    id, url: pricingUrl,
    async run({ today }) {
      const [api, st] = await Promise.all([
        getJSON(pricingUrl),
        statusUrl ? getJSON(statusUrl).catch(() => null) : Promise.resolve(null),
      ]);
      if (!api || !Array.isArray(api.data)) throw new Error('unexpected response shape');
      const sd = (st && st.data) || {};
      if (sd.quota_per_unit && sd.quota_per_unit !== 500000) throw new Error('non-default quota_per_unit ' + sd.quota_per_unit);
      if (opts.checkStatus) opts.checkStatus(sd);
      const F = factor(sd);
      const gr = groupRatioMap(api);
      const groupsOf = opts.groupsOf || ((m) => (m.enable_groups || []).filter(g => g in gr).map(g => ({ g, label: g, k: gr[g] })));
      const memo = new Map(); // identical billing_expr strings (e.g. timed peak/off-peak exprs) are evaluated once
      const baseTiers = (m) => {
        if (m.billing_mode !== 'tiered_expr' || !m.billing_expr || (m.quota_type || 0) !== 0) return newapiTiers(m, api);
        if (!memo.has(m.billing_expr)) { try { memo.set(m.billing_expr, newapiTiers(m, api)); } catch (e) { memo.set(m.billing_expr, e); } }
        const r = memo.get(m.billing_expr); if (r instanceof Error) throw r; return r;
      };
      const tiersOf = opts.tiersOf ? (m) => opts.tiersOf(m, api, baseTiers) : baseTiers;
      const rows = []; let skipped = 0, filtered = 0; const errors = {};
      for (const m of api.data) {
        if (!whitelistFamily(m.model_name)) { filtered++; continue; } // pre-filter (index.js applies the whitelist again)
        let tiers;
        try { tiers = tiersOf(m, api); } catch (e) { tiers = null; errors[e.message] = (errors[e.message] || 0) + 1; }
        let groups = groupsOf(m, api);
        if (opts.mode === 'lowest-group' && groups.length > 1) {
          const lo = groups.reduce((a, b) => (b.k < a.k ? b : a), groups[0]);
          groups = [{ ...lo, label: `${lo.label}（最低倍率组，共 ${groups.length} 个分组）` }];
        }
        if (!groups.length) { skipped++; errors['no public group'] = (errors['no public group'] || 0) + 1; continue; }
        for (const G of groups) {
          let rp = null;
          try { rp = resolvePricing(api, m, G.g, G.k, tiers); } catch { rp = null; }
          if (rp === 'skip') continue;
          const groupK = rp ? rp.k : modelGroupRatio(api, m, G.g, G.k);
          const k = rp && rp.final ? 1 : groupK * F;
          let useTiers = (rp && rp.tiers) ? rp.tiers : tiers;
          if (!useTiers) { skipped++; continue; }
          useTiers = adjustCacheTiers(m, G.g, useTiers, groupK);
          for (const t of useTiers) {
            const f = v => (v == null ? null : t.final ? v : (opts.round ? opts.round(v * k) : v * k));
            const extra = opts.noteOf ? opts.noteOf(m, G, api) : '';
            rows.push(withRecharge(makeRow(id, {
              sku: m.model_name, group: G.label, cond: `${G.condGroup || G.g}；${t.label}`, sym, vals: [f(t.in), f(t.out), f(t.cr)], today,
              note: `${rule}（${G.ratioText || `${G.g} ${G.k}x`}${F !== 1 ? `，币种系数 ${F}` : ''}）${extra || ''}`,
              label, source,
            }), recharge));
          }
        }
      }
      return { rows, skipped, info: { filtered_out_by_whitelist: filtered, skip_reasons: errors, currency_factor: F } };
    },
  };
}
