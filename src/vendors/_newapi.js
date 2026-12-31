// Shared runner for New-API sites (/api/pricing + /api/status). Display price = base ($/1M quota) × group ratio × currency factor.
import { getJSON, makeRow } from '../lib/common.js';
import { newapiTiers, publicGroups, modelGroupRatio, resolvePricing, adjustCacheTiers, groupRatioMap } from '../lib/newapi.js';

/**
 * opts: id, base (site origin), sym ('$'|'¥'), rule (note text), mode: 'per-group' | 'lowest-group',
 *       factor(status) -> currency factor applied after group ratio
 */
export function newapiVendor(opts) {
  const { id, base, sym, rule, mode = 'per-group', factor = () => 1 } = opts;
  const url = base + '/api/pricing';
  return {
    id, url,
    async run({ today }) {
      const [api, st] = await Promise.all([getJSON(url), getJSON(base + '/api/status').catch(() => null)]);
      if (!Array.isArray(api.data)) throw new Error('unexpected response shape');
      const sd = (st && st.data) || {};
      if (sd.quota_per_unit && sd.quota_per_unit !== 500000) throw new Error('non-default quota_per_unit ' + sd.quota_per_unit);
      const F = factor(sd);
      const gr = groupRatioMap(api);
      const rows = []; let skipped = 0; const errors = {};
      for (const m of api.data) {
        let tiers;
        try { tiers = newapiTiers(m, api); } catch (e) { tiers = null; errors[e.message] = (errors[e.message] || 0) + 1; } // group_pricing may still price some groups
        let groups = publicGroups(api, m);
        if (!groups.length) { skipped++; continue; }
        if (mode === 'lowest-group') {
          const lo = groups.reduce((a, g) => (gr[g] < gr[a] ? g : a), groups[0]);
          const n = groups.length;
          groups = [{ g: lo, label: `所有分组（页面默认卡片；最低倍率组 ${lo}，共 ${n} 个分组）` }];
        } else groups = groups.map(g => ({ g, label: g }));
        for (const { g, label } of groups) {
          let rp = null;
          try { rp = resolvePricing(api, m, g, gr[g], tiers); } catch { rp = null; }
          if (rp === 'skip') continue;
          const groupK = rp ? rp.k : modelGroupRatio(api, m, g, gr[g]);
          const k = rp && rp.final ? 1 : groupK * F;
          let useTiers = (rp && rp.tiers) ? rp.tiers : tiers;
          if (!useTiers) { skipped++; continue; }
          useTiers = adjustCacheTiers(m, g, useTiers, groupK);
          for (const t of useTiers) {
            const f = v => (v == null ? null : t.final ? v : v * k);
            rows.push(makeRow(id, {
              sku: m.model_name, group: label, cond: `${g} 分组；${t.label}`, sym, vals: [f(t.in), f(t.out), f(t.cr)], today,
              note: `${rule}（${g} ${gr[g]}x${F !== 1 ? `，币种系数 ${F}` : ''}）`,
            }));
          }
        }
      }
      return { rows, skipped, info: { skip_reasons: errors, currency_factor: F } };
    },
  };
}
