// New-API /api/pricing helpers: model_ratio×2 ($/1M quota), completion_ratio, cache_ratio, or billing_expr tiers.
import { exprTiers, Unsupported } from './expr.js';

/** [{label, in, out, cr}] in $ per 1M quota for one model (before group ratio); throws Unsupported for non-token models */
export function newapiTiers(m) {
  if ((m.quota_type || 0) !== 0) throw new Unsupported('per-call model');
  if (m.billing_mode === 'tiered_expr' && m.billing_expr) {
    return exprTiers(m.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null }));
  }
  if (!m.model_ratio) throw new Unsupported('no model_ratio');
  const i = m.model_ratio * 2;
  return [{ label: '标准档', in: i, out: i * (m.completion_ratio || 1), cr: m.cache_ratio != null ? i * m.cache_ratio : null }];
}

/** public groups the model is enabled in (only groups with a published ratio) */
export function publicGroups(api, m) {
  const gr = api.group_ratio || {};
  return (m.enable_groups || []).filter(g => g in gr);
}

/**
 * Per-group pricing override (group_pricing[g], newer New-API forks e.g. yinziapi): the group has its own
 * model_ratio/completion_ratio/cache_ratio or billing_expr, and effective_group_ratio replaces group_ratio[g].
 * Display price = tiers × k (× currency factor), tiers in $ per 1M quota before k.
 * Returns null when the model has no override for this group (caller falls back to top-level tiers × group_ratio),
 * 'skip' when the override bills per-call (quota_type≠0) even if the top level is per-token.
 */
export function groupPricingTiers(m, g) {
  const gp = m.group_pricing && m.group_pricing[g];
  if (!gp || typeof gp !== 'object') return null;
  if ((gp.quota_type || 0) !== 0) return 'skip';
  const k = gp.effective_group_ratio ?? gp.base_group_ratio;
  if (typeof k !== 'number') return null;
  if (gp.billing_mode === 'tiered_expr' && gp.billing_expr) {
    return { k, tiers: exprTiers(gp.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
  }
  if (gp.model_ratio != null) {
    const i = gp.model_ratio * 2;
    return { k, tiers: [{ label: '标准档', in: i, out: i * (gp.completion_ratio || 1), cr: gp.cache_ratio != null ? i * gp.cache_ratio : null }] };
  }
  return null;
}

/** Per-model group ratio override: m.group_ratio[g] or api.model_group_ratio[sku][g] replaces group_ratio[g]
 *  (most entries equal group_ratio[g]; differing ones are real overrides, e.g. busapi 0.3 vs 1).
 *  api.group_model_ratio[g][sku] is the same replacement semantics (modelsell/dragonapi, verified
 *  2026-12-16 against modelsell pricing page: page shows base × group_model_ratio, e.g. DeepSeek
 *  V4.1 Flash Volcengine $0.135 = $0.3 × 0.45, not × group_ratio 0.8 nor × 0.8×0.45).
 *  api.pricing_groups (xyc/xycai): group_ratio is a placeholder 1; the visitor (tier t0) effective
 *  ratio is pricing_groups[key=g].model_discounts[sku] ?? .discount (verified 2026-12-16 in the
 *  pricing-page bundle: price = official × discountOf(t0) × rate; tier_discounts t1/t2/v1 are
 *  member tiers, not visitor display). */
export function modelGroupRatio(api, m, g, fallback) {
  const a = m.group_ratio && m.group_ratio[g];
  if (typeof a === 'number') return a;
  const b = api && api.model_group_ratio && api.model_group_ratio[m.model_name] && api.model_group_ratio[m.model_name][g];
  if (typeof b === 'number') return b;
  const c = api && api.group_model_ratio && api.group_model_ratio[g] && api.group_model_ratio[g][m.model_name];
  if (typeof c === 'number') return c;
  const pg = api && Array.isArray(api.pricing_groups) && api.pricing_groups.find(x => x && x.key === g);
  if (pg) {
    const d = pg.model_discounts && pg.model_discounts[m.model_name];
    if (typeof d === 'number') return d;
    if (typeof pg.discount === 'number') return pg.discount;
  }
  return fallback;
}

/**
 * Top-level per-group/per-model pricing override (api.group_model_pricing[g][sku], lingxiaihub):
 * entry.group_ratio replaces group_ratio[g] (or 1 when ignore_group_ratio), entry.billing_expr
 * replaces the model's billing expression for that group (verified 2026-12-16 in the pricing-page
 * bundle: effective ratio = ignore_group_ratio ? 1 : entry.group_ratio ?? group_ratio[g]).
 * Returns null when absent, or when the entry carries direct price fields instead (aruhub media
 * groups, unverified display semantics — left on the current algorithm).
 */
export function groupModelPricingTiers(api, m, g, fallbackK) {
  const e = api && api.group_model_pricing && api.group_model_pricing[g] && api.group_model_pricing[g][m.model_name];
  if (!e || typeof e !== 'object') return null;
  if (e.input_price != null || e.output_price != null) return null;
  const k = e.ignore_group_ratio ? 1 : (typeof e.group_ratio === 'number' ? e.group_ratio : fallbackK);
  if (typeof k !== 'number') return null;
  if (e.billing_expr) {
    return { k, tiers: exprTiers(e.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
  }
  return { k, tiers: null };
}
