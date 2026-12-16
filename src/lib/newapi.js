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
