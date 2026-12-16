// Sub2API "model-plaza" helpers (破晓 / 华龙 / SevenAI / InferAI / LvLv API): per-token prices, tiers by context interval.
import { tierLabelOfRange } from './common.js';

function tierLabel(it) {
  if (it.tier_label) {
    const m = /(≤|<=|>)\s*(\d+)\s*K/i.exec(it.tier_label);
    if (m) return (m[1] === '>' ? '>' : '≤') + m[2] + 'K';
    return it.tier_label;
  }
  return tierLabelOfRange(it.min_tokens || 0, it.max_tokens || 0);
}

/** [{label, in, out, cr}] per-token prices (null when absent). Mirrors v5lib.sub2api_tiers. */
export function sub2apiTiers(p) {
  const ints = p.intervals || [];
  if (!ints.length) return [{ label: '标准档', in: p.input_price, out: p.output_price, cr: p.cache_read_price }];
  return [...ints].sort((a, b) => a.min_tokens - b.min_tokens).map(it => {
    const pick = (k) => it[k + '_price'] ?? (it[k + '_multiplier'] != null && p[k + '_price'] != null ? p[k + '_price'] * it[k + '_multiplier'] : null);
    return { label: tierLabel(it), in: pick('input'), out: pick('output'), cr: pick('cache_read') };
  });
}

export const isTokenPricing = p => p && (p.billing_mode || 'token') === 'token' && p.input_price != null && p.output_price != null;

export function peakNote(g) {
  return g.peak_rate_enabled ? `；高峰 ${g.peak_start}–${g.peak_end} ×${g.peak_rate_multiplier}` : '';
}
