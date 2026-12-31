// New-API /api/pricing helpers: model_ratio×2 ($/1M quota), completion_ratio, cache_ratio, or billing_expr tiers.
// 2026-12-18 pricing-field patrol triage (230 hosts): many forks carry override/direct-price fields that
// replace the top-level formula. Verified per field class against visitor display (bundle formula or
// display/effective fields in the response); see resolvePricing below.
import { exprTiers, Unsupported } from './expr.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ratioTier = (mr, cr, cache, label = '标准档') => {
  const i = mr * 2;
  return { label, in: i, out: i * (cr || 1), cr: cache != null ? i * cache : null };
};
const kLabel = (min, max) => {
  const k = n => (n % 1000 === 0 ? `${n / 1000}K` : `${n}`);
  if (!min && max) return `≤${k(max)}`;
  if (min && !max) return `>${k(min)}`;
  if (min && max) return `${k(min)}–${k(max)}`;
  return '标准档';
};
const parseJSON = s => { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch { return null; } };

/** channel_pricing entry (gpulink ¥ direct prices, mr=37.5 placeholder): final ¥ tiers, incl. peak rules. */
function channelPricingTiers(m) {
  const e = Array.isArray(m.channel_pricing) && m.channel_pricing.find(x => x && x.pricing_strategy === 'token');
  if (!e) return null;
  const tiers = [];
  const it = parseJSON(e.input_tiers);
  if (Array.isArray(it) && it.length) {
    for (const t of it) tiers.push({ label: kLabel(t.min_tokens, t.max_tokens), in: t.input_price, out: t.output_price, cr: t.cache_read_price ?? null, final: true });
  } else if (num(e.input_price) && e.input_price > 0) {
    tiers.push({ label: '标准档', in: e.input_price, out: e.output_price, cr: num(e.cache_unit_price) || null, final: true });
  }
  if (!tiers.length) return null;
  const rules = parseJSON(e.time_pricing_rules);
  for (const p of (rules && rules.peak_periods) || []) {
    if (p.prices && num(p.prices.input_price)) {
      const days = Array.isArray(p.days) && p.days.length && p.days.length < 7 ? '工作日' : '';
      tiers.push({ label: `高峰（${days}${p.start}–${p.end}）`, in: p.prices.input_price, out: p.prices.output_price, cr: num(p.prices.cache_unit_price) ?? (tiers[0].cr != null ? tiers[0].cr * 2 : null), final: true });
    }
  }
  return tiers;
}

/** context_pricing: array form = direct $ tiers (verytoken, mr placeholder); object form = $/1M tier prices (apextoken). */
function contextPricingTiers(m) {
  const cp = m.context_pricing;
  if (Array.isArray(cp) && cp.length && num(cp[0].input_price) != null) {
    return cp.map((t, ix) => ({ label: kLabel(ix ? cp[ix - 1].max_input_tokens : 0, t.max_input_tokens), in: t.input_price, out: t.output_price, cr: t.cached_input_price ?? null }));
  }
  if (cp && Array.isArray(cp.tiers) && cp.tiers.length && cp.tiers[0].prices) {
    return cp.tiers.map(t => ({
      label: kLabel(t.min_inclusive, t.max_exclusive ? t.max_exclusive - 1 : null),
      in: t.prices.input_per_million, out: t.prices.output_per_million, cr: t.prices.cache_read_per_million ?? null,
    }));
  }
  return null;
}

/** Long-context / time-of-use extra tiers carried beside a plain ratio base. Returns full tier list or null. */
function structuredTiers(api, m) {
  const mr = m.model_ratio, base = mr ? ratioTier(mr, m.completion_ratio, m.cache_ratio) : null;
  // tier_billing_rules: per-range ratio sets (metaapi)
  if (Array.isArray(m.tier_billing_rules) && m.tier_billing_rules.length > 1) {
    return m.tier_billing_rules.map(r => ratioTier(r.model_ratio, r.completion_ratio, r.cache_ratio, kLabel(r.min_input_tokens, r.max_input_tokens)));
  }
  // prompt_length_pricing: tier completion/cache ratios are relative to tier input (mountainsea)
  if (m.prompt_length_pricing && Array.isArray(m.prompt_length_pricing.tiers) && base) {
    const out = [{ ...base, label: kLabel(0, m.prompt_length_pricing.tiers[0].threshold_tokens) }];
    for (const t of m.prompt_length_pricing.tiers) {
      const i = base.in * (t.input_ratio || 1);
      out.push({ label: kLabel(t.threshold_tokens, null), in: i, out: i * (t.completion_ratio || 1), cr: t.cache_ratio != null ? i * t.cache_ratio : null });
    }
    return out;
  }
  // token_tier_pricing: first tier = base, later tiers direct prices (supertoken)
  const ttp = m.token_tier_pricing && m.token_tier_pricing.rule && m.token_tier_pricing.rule.tiers;
  if (Array.isArray(ttp) && ttp.length > 1 && base) {
    return ttp.map((t, ix) => t.use_base_price || ix === 0
      ? { ...base, label: kLabel(0, t.up_to_inclusive) }
      : { label: kLabel(ttp[ix - 1].up_to_inclusive, null), in: t.prices.input, out: t.prices.output, cr: t.prices.cached_input ?? null });
  }
  // text_pricing rows: multipliers on base (token123)
  if (m.text_pricing && Array.isArray(m.text_pricing.rows) && m.text_pricing.rows.length > 1 && base) {
    return m.text_pricing.rows.map(r => ({
      label: kLabel(r.min_prompt_tokens, r.max_prompt_tokens),
      in: base.in * (r.input_multiplier || 1), out: base.out * (r.output_multiplier || 1),
      cr: base.cr != null ? base.cr * (r.cache_read_multiplier || 1) : null,
    }));
  }
  // tiered_input/completion/cache_ratio: per-range multipliers on base (fcloudai)
  if (Array.isArray(m.tiered_input_ratio) && m.tiered_input_ratio.length > 1 && base) {
    const comp = m.tiered_completion_ratio || [], cache = m.tiered_cache_ratio || [];
    return m.tiered_input_ratio.map((t, ix) => ({
      label: kLabel(ix ? m.tiered_input_ratio[ix - 1].max_tokens : 0, t.max_tokens),
      in: base.in * t.ratio, out: base.out * ((comp[ix] && comp[ix].ratio) || 1),
      cr: base.cr != null ? base.cr * ((cache[ix] && cache[ix].ratio) || 1) : null,
    }));
  }
  // long_context_tier: >threshold multipliers (soruxgpt/beefapi)
  if (m.long_context_tier && num(m.long_context_tier.threshold) && base) {
    const t = m.long_context_tier;
    return [{ ...base, label: kLabel(0, t.threshold) },
      { label: kLabel(t.threshold, null), in: base.in * (t.input_ratio || 1), out: base.out * (t.output_ratio || 1), cr: base.cr != null ? base.cr * (t.cache_ratio ?? t.input_ratio ?? 1) : null }];
  }
  // input_tiers: direct ¥/1M tiers (helixhubs; input_cny_per_m = mr×2)
  if (Array.isArray(m.input_tiers) && m.input_tiers.length && num(m.input_tiers[0].input_cny_per_m) != null) {
    return m.input_tiers.map(t => ({ label: kLabel(t.min_input_tokens, t.max_input_tokens || null), in: t.input_cny_per_m, out: t.output_cny_per_m, cr: t.cache_hit_cny_per_m || null }));
  }
  // time_based_pricing periods with own ratios (gengxi: base mr = peak)
  const tbp = m.time_based_pricing;
  if (tbp && Array.isArray(tbp.periods) && tbp.periods.length) {
    const byRatio = new Map();
    for (const p of tbp.periods) {
      if (num(p.model_ratio) == null) continue;
      const key = [p.model_ratio, p.completion_ratio, p.cache_ratio].join('|');
      if (!byRatio.has(key)) byRatio.set(key, { p, windows: [] });
      byRatio.get(key).windows.push(`${p.start}–${p.end}`);
    }
    if (byRatio.size > 1) return [...byRatio.values()].map(({ p, windows }) =>
      ratioTier(p.model_ratio, p.completion_ratio, p.cache_ratio, `${p.name || '时段'}（${windows.join('、')}）`));
  }
  // time_based_pricing {default, slots} with mr=0 (zhisuaninfo): in = ratio×2 ¥ final
  if (tbp && tbp.default && Array.isArray(tbp.slots)) {
    const mk = (x, label) => ({ label, in: x.ratio * 2, out: x.ratio * 2 * (x.completion_ratio || 1), cr: x.cache_ratio != null ? x.ratio * 2 * x.cache_ratio : null, final: true });
    const out = [mk(tbp.default, tbp.default.name || '低谷')];
    for (const s of tbp.slots) {
      const windows = (s.ranges || []).map(r => `${r.start}–${r.end}`).join('、');
      out.push(mk(s, `${s.name || '高峰'}（${Array.isArray(s.weekdays) && s.weekdays.length < 7 ? '工作日' : ''}${windows}）`));
    }
    return out;
  }
  // time_period_pricing: peak/off-peak ¥ direct (ai4net)
  if (m.time_period_pricing && m.time_period_pricing.peak && m.time_period_pricing.off_peak) {
    const t = m.time_period_pricing;
    const windows = (t.peak_periods || []).map(p => `${p.start}–${p.end}`).join('、');
    return [
      { label: '低谷', in: t.off_peak.input, out: t.off_peak.output, cr: t.off_peak.cache_hit ?? null, final: true },
      { label: `高峰（工作日${windows}）`, in: t.peak.input, out: t.peak.output, cr: t.peak.cache_hit ?? null, final: true },
    ];
  }
  if (!base) return null;
  const extra = [];
  // offpeak_*_ratio: valley tier beside peak base (wrduai)
  if (num(m.offpeak_model_ratio)) {
    extra.push(ratioTier(m.offpeak_model_ratio, m.offpeak_completion_ratio ?? m.completion_ratio, m.offpeak_cache_ratio ?? m.cache_ratio, '低谷'));
  }
  // peak_pricing_rules: peak = base × ratio (xfxai)
  if (Array.isArray(m.peak_pricing_rules) && m.peak_pricing_rules.length) {
    const r = m.peak_pricing_rules[0];
    if (num(r.ratio) && r.ratio !== 1) {
      const windows = m.peak_pricing_rules.map(x => `${x.start}–${x.end}`).join('、');
      extra.push({ label: `高峰（工作日${windows}）`, in: base.in * r.ratio, out: base.out * r.ratio, cr: base.cr != null ? base.cr * r.ratio : null });
    }
  }
  // time_slot_pricing: peak slots multiply base (fcloudai deepseek)
  if (Array.isArray(m.time_slot_pricing)) {
    const slots = m.time_slot_pricing.filter(s => num(s.input_ratio) && s.input_ratio !== 1);
    if (slots.length) {
      const s = slots[0];
      const windows = slots.map(x => `${x.start_time}–${x.end_time}`).join('、');
      extra.push({ label: `高峰（工作日${windows}${s.exclude_holidays ? '，法定节假日除外' : ''}）`, in: base.in * s.input_ratio, out: base.out * (s.completion_ratio || s.input_ratio), cr: base.cr != null ? base.cr * (s.cache_ratio || s.input_ratio) : null });
    }
  }
  return extra.length ? [base, ...extra] : null;
}

/** [{label, in, out, cr, final?}] in $ per 1M quota for one model (before group ratio; final tiers are
 *  already visitor-display amounts and must not be multiplied); throws Unsupported for non-token models */
export function newapiTiers(m, api) {
  if ((m.quota_type || 0) !== 0) throw new Unsupported('per-call model');
  // pricing_class (ai-pixel market fork, bundle-verified 2026-12-19): only 'token' models display
  // token prices; fixed_call/task_usage display per-call amounts and 'unpriced' has no price —
  // their model_ratio is the 37.5 placeholder, so ratio tiers would fabricate rows (grok-4.7@500k).
  if (m.pricing_class && m.pricing_class !== 'token') throw new Unsupported('pricing_class ' + m.pricing_class);
  if (m.billing_mode === 'tiered_expr' && m.billing_expr) {
    let tiers = exprTiers(m.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null }));
    // display_discount_price (xmax): visitor input price is expr input × 0.36 uniformly
    const dd = typeof m.display_discount_price === 'string' && /\$([0-9.]+)/.exec(m.display_discount_price);
    if (dd && tiers[0].in > 0) {
      const s = Number(dd[1]) / tiers[0].in;
      if (s > 0 && Math.abs(s - 1) > 0.001) tiers = tiers.map(t => ({ ...t, in: t.in * s, out: t.out * s, cr: t.cr != null ? t.cr * s : null }));
    }
    if (num(m.price_multiplier) && m.price_multiplier !== 1) {
      tiers = tiers.map(t => ({ ...t, in: t.in * m.price_multiplier, out: t.out * m.price_multiplier, cr: t.cr != null ? t.cr * m.price_multiplier : null }));
    }
    // model_discount_ratio (tokex, bundle-verified 2026-12-23): visitor price = expr × group_ratio × discount
    if (num(m.model_discount_ratio) && m.model_discount_ratio >= 0 && m.model_discount_ratio !== 1) {
      tiers = tiers.map(t => ({ ...t, in: t.in * m.model_discount_ratio, out: t.out * m.model_discount_ratio, cr: t.cr != null ? t.cr * m.model_discount_ratio : null }));
    }
    return tiers;
  }
  const structured = structuredTiers(api, m);
  if (structured) return structured;
  // placeholder mr (37.5) with real prices elsewhere
  if (!m.model_ratio || m.model_ratio >= 37.5) {
    const cp = channelPricingTiers(m) || contextPricingTiers(m);
    if (cp) return cp;
  }
  if (!m.model_ratio) {
    // direct per-1M prices (codex-relay input/output/cache_price + price_tiers)
    if (num(m.input_price) && num(m.output_price)) {
      if (Array.isArray(m.price_tiers) && m.price_tiers.length > 1) {
        return m.price_tiers.map((t, ix) => ({
          label: kLabel(ix ? m.price_tiers[ix - 1].up_to : 0, t.up_to || null),
          in: t.input_price, out: t.output_price, cr: t.cache_price ?? null,
        }));
      }
      return [{ label: '标准档', in: m.input_price, out: m.output_price, cr: m.cache_price ?? null }];
    }
    // prices{mode:token,input,output,cache_read} (mikucode mr=0)
    if (m.prices && m.prices.mode === 'token' && m.prices.input != null) {
      return [{ label: '标准档', in: Number(m.prices.input), out: Number(m.prices.output), cr: m.prices.cache_read != null ? Number(m.prices.cache_read) : null }];
    }
    throw new Unsupported('no model_ratio');
  }
  const cp = contextPricingTiers(m);
  if (cp) return cp;
  let tiers = [ratioTier(m.model_ratio, m.completion_ratio, m.cache_ratio)];
  // price_multiplier: expr/ratio is official price, visitor pays ×multiplier (lukapi)
  if (num(m.price_multiplier) && m.price_multiplier !== 1) {
    tiers = tiers.map(t => ({ ...t, in: t.in * m.price_multiplier, out: t.out * m.price_multiplier, cr: t.cr != null ? t.cr * m.price_multiplier : null }));
  }
  return tiers;
}

/** Effective group ratio map. Some forks (sudocode, bundle-verified 2026-12-31) drop group_ratio and
 *  publish group_discount instead. Their frontend derives group_ratio[g] = group_discount[g] * 6.89
 *  but then displays model_ratio*2/6.89 * group_ratio, so the visitor price is base * group_discount:
 *  the discount itself is the effective multiplier for our base-price formula. */
export function groupRatioMap(api) {
  if (api.group_ratio) return api.group_ratio;
  if (api.group_discount && typeof api.group_discount === 'object') {
    return { ...api.group_discount };
  }
  return {};
}

/** public groups the model is enabled in (only groups with a published ratio) */
export function publicGroups(api, m) {
  const gr = groupRatioMap(api);
  return (m.enable_groups || []).filter(g => g in gr);
}

/**
 * Per-group pricing override (group_pricing[g], newer New-API forks e.g. yinziapi): the group has its own
 * model_ratio/completion_ratio/cache_ratio or billing_expr, and effective_group_ratio replaces group_ratio[g].
 * Display price = tiers × k (× currency factor), tiers in $ per 1M quota before k.
 * Returns null when the model has no override for this group (caller falls back to top-level tiers × group_ratio),
 * 'skip' when the override bills per-call (quota_type≠0) even if the top level is per-token.
 * 2026-12-18 patrol: entry without effective/base ratio — wallet_ratio is the visitor k (apichatgpt,
 * bundle-verified; monthly/weekly/subscription are member tiers), else entry is a full model object
 * priced at group_ratio[g] (orbiorbi, top-level mr is placeholder).
 */
export function groupPricingTiers(m, g, fallbackK) {
  const gp = m.group_pricing && m.group_pricing[g];
  if (!gp || typeof gp !== 'object') return null;
  if ((gp.quota_type || 0) !== 0 || gp.billing_type === 'per_call' || gp.free_in_group) return 'skip';
  const k = gp.effective_group_ratio ?? gp.base_group_ratio ?? gp.wallet_ratio ?? gp.display_ratio ?? fallbackK;
  if (typeof k !== 'number') return null;
  if (gp.billing_mode === 'tiered_expr' && gp.billing_expr) {
    try {
      return { k, tiers: exprTiers(gp.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
    } catch { /* fall through to entry ratios */ }
  }
  if (gp.model_ratio != null && gp.model_ratio < 37.5) {
    return { k, tiers: [ratioTier(gp.model_ratio, gp.completion_ratio, gp.cache_ratio)] };
  }
  if (gp.model_ratio != null) return { k, tiers: null }; // placeholder mr: base tiers at wallet k (apichatgpt)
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
 *  member tiers, not visitor display).
 *  2026-12-18 patrol additions (all verified against response display fields / bundles):
 *  m.group_ratio_override[g] dict replaces (mirrorcoding); api.route_ratio[sku][g] replaces (cloudlte);
 *  api.reference_pricing.models[sku][g].model_group_ratio replaces (dddai);
 *  m.channel_discount_min==max is the effective ratio (dot-api); m.group_channel_ratio_min[g] replaces
 *  when it is the model's only public group (linklm; multi-group channel stats left alone);
 *  api.logical_groups + m.effective_groups[g] maps to the real subgroup ratio (lingapi);
 *  m.extra_group_ratio[g] ADDS to group_ratio[g] (wulusai, bundle-verified o(e,t)=e+t). */
export function modelGroupRatio(api, m, g, fallback) {
  const a = m.group_ratio && m.group_ratio[g];
  if (typeof a === 'number') return a;
  const b = api && api.model_group_ratio && api.model_group_ratio[m.model_name] && api.model_group_ratio[m.model_name][g];
  if (typeof b === 'number') return b;
  const c = api && api.group_model_ratio && api.group_model_ratio[g] && api.group_model_ratio[g][m.model_name];
  if (typeof c === 'number') return c;
  // api.line_ratio[g][sku] replaces group_ratio[g] for that model (lunaria, bundle-verified
  // 2026-12-25: effective ratio map = {...group_ratio, ...line_ratio entries containing the model})
  const lr = api && api.line_ratio && api.line_ratio[g] && api.line_ratio[g][m.model_name];
  if (typeof lr === 'number') return lr;
  const pg = api && Array.isArray(api.pricing_groups) && api.pricing_groups.find(x => x && x.key === g);
  if (pg) {
    const d = pg.model_discounts && pg.model_discounts[m.model_name];
    if (typeof d === 'number') return d;
    if (typeof pg.discount === 'number') return pg.discount;
  }
  const ov = m.group_ratio_override && typeof m.group_ratio_override === 'object' && m.group_ratio_override[g];
  if (typeof ov === 'number') return ov;
  // group_ratio_overrides[g] (autoflow, bundle-verified 2026-12-24: frontend merges it over
  // group_ratio per model) replaces group_ratio[g]
  const ovs = m.group_ratio_overrides && typeof m.group_ratio_overrides === 'object' && m.group_ratio_overrides[g];
  if (typeof ovs === 'number') return ovs;
  const rr = api && api.route_ratio && api.route_ratio[m.model_name] && api.route_ratio[m.model_name][g];
  if (typeof rr === 'number') return rr;
  const ref = api && api.reference_pricing && api.reference_pricing.models && api.reference_pricing.models[m.model_name]
    && api.reference_pricing.models[m.model_name][g] && api.reference_pricing.models[m.model_name][g].model_group_ratio;
  if (typeof ref === 'number') return ref;
  if (num(m.channel_discount_min) && m.channel_discount_min === m.channel_discount_max) return m.channel_discount_min;
  const eff = m.effective_groups && m.effective_groups[g];
  if (eff && api && api.group_ratio && typeof api.group_ratio[eff] === 'number') return api.group_ratio[eff];
  const cmin = m.group_channel_ratio_min && m.group_channel_ratio_min[g];
  if (typeof cmin === 'number' && publicGroups(api, m).length === 1) return cmin;
  const extra = m.extra_group_ratio && m.extra_group_ratio[g];
  if (typeof extra === 'number' && typeof fallback === 'number') {
    const sum = fallback + extra;
    return sum > 0 ? sum : fallback;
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

/** Cache-column adjustments (2026-12-18 patrol): group_cache_ratio[g] multiplies the cache-read price
 *  (token.me.uk mirrors, bundle-verified; missing group = 0.5, ≤0 = 1); cache_ratio_use_group_ratio=false
 *  means cache price does not take the group ratio (tokenstore, bundle-verified). */
export function adjustCacheTiers(m, g, tiers, groupK) {
  let mult = 1;
  if (m.group_cache_ratio && typeof m.group_cache_ratio === 'object') {
    const v = m.group_cache_ratio[g];
    mult = typeof v === 'number' ? (v > 0 ? v : 1) : 0.5;
  }
  if (m.cache_ratio_use_group_ratio === false && groupK) mult /= groupK;
  if (mult === 1) return tiers;
  return tiers.map(t => (t.cr != null && !t.final ? { ...t, cr: t.cr * mult } : t));
}

/**
 * Resolve per-group pricing beyond the base tiers. Returns:
 *  'skip' — group bills per-call/fixed or is a logical aggregate with no effective subgroup;
 *  {k, tiers} — tiers × k × currency factor (tiers null = use base tiers);
 *  {k:1, tiers, final:true} — tiers already visitor amounts (platform ¥ prices), no multiplication;
 *  null — caller uses base tiers × modelGroupRatio.
 */
export function resolvePricing(api, m, g, fallbackK, baseTiers) {
  // per-call group variants: fixed channel expr / per-call group price
  const cp = m.channel_prices && m.channel_prices[g];
  if (Array.isArray(cp) && cp.some(x => typeof x === 'string' && x.includes('fixed('))) return 'skip';
  if (m.per_call_group_price && typeof m.per_call_group_price[g] === 'number') return 'skip';
  // request_group_prices_usd[g] (xiaofuli, bundle-verified 2026-12-24): group bills per request
  // ($0.02/次）, model_ratio is a placeholder — no token row for that group
  if (m.request_group_prices_usd && typeof m.request_group_prices_usd[g] === 'number') return 'skip';
  // logical aggregate group without effective subgroup mapping (suanwuyou default): not a visitor row
  if (api && api.logical_groups && Array.isArray(api.logical_groups[g]) && api.logical_groups[g].length > 1
    && !(m.effective_groups && m.effective_groups[g])) return 'skip';
  // channel_ratio interval (mashiro gpt自动): min<max is a range price; min==max replaces group ratio
  const chr = m.channel_ratio && m.channel_ratio[g];
  if (chr && num(chr.min) != null && num(chr.max) != null) {
    if (chr.min !== chr.max) return 'skip';
    return { k: chr.min, tiers: null };
  }
  const gt = groupPricingTiers(m, g, fallbackK) || groupModelPricingTiers(api, m, g, fallbackK);
  if (gt) return gt;
  // model-level group_model_pricing[g].billing_expr replaces top expr (xiwang)
  const mgp = m.group_model_pricing && m.group_model_pricing[g];
  if (mgp && mgp.billing_expr) {
    return { k: fallbackK, tiers: exprTiers(mgp.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
  }
  // channel_pricing per-group expr differing from top (oaiapis az-gpt)
  if (Array.isArray(m.channel_pricing)) {
    const e = m.channel_pricing.find(x => x && Array.isArray(x.groups) && x.groups.includes(g) && x.billing_expr);
    if (e && e.billing_expr !== m.billing_expr) {
      return { k: fallbackK, tiers: exprTiers(e.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
    }
  }
  // platform_price_overrides["vendor:group"] ¥ final amounts (dwchainless, bundle-verified)
  if (m.platform_price_overrides && typeof m.platform_price_overrides === 'object') {
    for (const [key, v] of Object.entries(m.platform_price_overrides)) {
      if (!key.endsWith(':' + g) || !v) continue;
      const tp = parseJSON(v.platform_tiered_prices);
      if (tp && typeof tp === 'object') {
        const tiers = Object.entries(tp).map(([label, p]) => ({ label, in: p.input, out: p.output, cr: p.cache ?? null, final: true }));
        if (tiers.length) return { k: 1, tiers, final: true };
      }
      if (num(v.input) != null) return { k: 1, tiers: [{ label: '标准档', in: v.input, out: v.output, cr: v.cache ?? null, final: true }], final: true };
    }
  }
  // price_currency CNY + per-million direct ¥ (acucompute: no group ratio, no FX)
  if (m.price_currency === 'CNY' && num(m.input_price_per_million) != null) {
    return { k: 1, final: true, tiers: [{ label: '标准档', in: m.input_price_per_million, out: m.output_price_per_million, cr: m.cached_input_price_per_million ?? null, final: true }] };
  }
  // group_billing[sku][g].billing_expr peak/off-peak expr (mixapi)
  const gb = api && api.group_billing && api.group_billing[m.model_name] && api.group_billing[m.model_name][g];
  if (gb && gb.billing_expr) {
    return { k: fallbackK, tiers: exprTiers(gb.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })) };
  }
  if (!baseTiers) return null;
  // dynamic_billing[sku]: long-context tier, optionally restricted to groups (sudocode)
  const dyn = api && api.dynamic_billing && api.dynamic_billing[m.model_name];
  if (dyn && num(dyn.threshold) && m.model_ratio && (!Array.isArray(dyn.groups) || dyn.groups.includes(g))) {
    const i = m.model_ratio * 2;
    return { k: fallbackK, tiers: [...baseTiers, {
      label: kLabel(dyn.threshold, null),
      in: i * (dyn.input_ratio || 1), out: i * (dyn.output_ratio || 1),
      cr: dyn.cache_read_ratio != null ? i * dyn.cache_read_ratio : null,
    }] };
  }
  // group_time_pricing[g]: valley default_multiplier / peak period multiplier on base (astralgate)
  const gtp = m.group_time_pricing && m.group_time_pricing[g];
  if (gtp && num(gtp.default_multiplier) != null && Array.isArray(gtp.periods) && gtp.periods.length) {
    const peak = gtp.periods[0].multiplier;
    const windows = gtp.periods.map(p => `${p.start_time}–${p.end_time}`).join('、');
    const scale = (t, s, label) => ({ label, in: t.in * s, out: t.out * s, cr: t.cr != null ? t.cr * s : null });
    const tiers = [];
    for (const t of baseTiers) {
      tiers.push(scale(t, gtp.default_multiplier, `低谷${baseTiers.length > 1 ? '；' + t.label : ''}`));
      tiers.push(scale(t, peak, `高峰（${gtp.weekdays_only ? '工作日' : ''}${windows}）${baseTiers.length > 1 ? '；' + t.label : ''}`));
    }
    return { k: fallbackK, tiers };
  }
  return null;
}
