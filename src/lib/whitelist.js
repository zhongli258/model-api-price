// Model whitelist (user rule, 2026-11-27). Applied to every row (auto vendors, KV fallback rows, manual rows)
// BEFORE the lowest-flag computation, so every cron / manual refresh keeps only these models:
//   Claude: version >= 4.5 only (user update v9, 2026-11-27): claude-opus/sonnet/haiku-4-5 / 4.5, opus-4-6/4.7/4.8, all 5.x (incl. fable,
//     mythos), any prefix (kiro-, anthropic/) / :batch / -thinking. Dropped: 1.x/instant, 2, 3, 3.5, 3.7, sonnet-4, opus-4, opus-4-1, and versionless
//     aliases (claude-*-latest, ~anthropic/claude-*-latest) or codenames without a claude version (claude-neptune-v2).
//     Both naming styles: claude-3-5-sonnet = 3.5, claude-sonnet-4-5 = 4.5; date stamps are not minors (claude-sonnet-4-20250514 = 4.0).
//   GPT: version >= 5.5 · DeepSeek: v4.1-flash and its variants only · GLM: >= 5.3
//   Qwen: major >= 4 · Kimi: k >= 3.1 · Grok: >= 4.7 (minor read as a decimal, so grok-4.20 = 4.2 < 4.7) · everything else removed.
//   Gemini: version >= 3.8 only (user update 2026-12-17, raised from 3.5): gemini-3.8-*, gemini-4-* incl. codenames (any prefix / :batch).
//     Dropped: 2.5, 3, 3.1, 3.5, 3.6, 3.7, unversioned aliases (gemini-pro, gemini-flash-latest, ~google/gemini-*-latest, gemini-exp-*),
//     and non-versioned specials (gemini-nano-banana-*, gemini-omni-1.x, gemini-robotics-er-1.5). Gemma is not kept.
//   Embedding models (SKU contains "embed") are always removed.
//   Plus: drop any SKU stating a total parameter size under 100B (first NNb token; aNNb active size ignored; NNt = trillions).
// Kept rows also get their canonical model name (lib/canon.js: row.canon/row.canonKey, variant note in 条件/档位).
// Family = the leftmost family keyword in the SKU's last path segment (so deepseek-r1-distill-qwen is DeepSeek, not Qwen).

import { applyCanon } from './canon.js';

const FAMILY_KEYS = [
  ['claude', 'Claude'], ['gpt', 'GPT'], ['deepseek', 'DeepSeek'], ['glm', 'GLM'], ['qwen', 'Qwen'], ['kimi', 'Kimi'],
  // non-whitelisted families, only so that a SKU led by one of them is not misread as a whitelisted one
  ['moonshot', 'Kimi'], ['qwq', 'Qwen'], ['qvq', 'Qwen'],
  ['gemini', 'Gemini'], ['gemma', 'Gemma'], ['grok', 'Grok'], ['llama', 'Llama'], ['mistral', 'Mistral'], ['mixtral', 'Mistral'],
  ['minimax', 'MiniMax'], ['doubao', 'Doubao'], ['ernie', 'ERNIE'], ['hunyuan', 'Hunyuan'], ['janus', 'DeepSeek'],
];

function cleanSku(sku) {
  let s = String(sku).replace(/^`|`$/g, '').trim().toLowerCase();
  s = s.replace(/^~+/, '');
  if (s.includes('/')) s = s.slice(s.lastIndexOf('/') + 1);
  return s;
}

function familyOf(s) {
  let best = null, bestPos = Infinity;
  for (const [k, fam] of FAMILY_KEYS) {
    const re = new RegExp('(?<![a-z])' + k, 'g');
    const m = re.exec(s);
    if (m && m.index < bestPos) { bestPos = m.index; best = { fam, pos: m.index, key: k }; }
  }
  return best;
}

// "major.minor" with "." or a single-digit "-minor" (claude-style 5-5); dates like gpt-5-2025-08-07 are not a minor version.
// Returns [major, minor, minorDigits]: the minor is a decimal fraction, so 4.20 < 4.7 (grok rule) — compare via ge().
function ver(str) {
  const m = /^(\d+)(?:\.(\d+)|-(\d)(?![\d.]))?/.exec(str);
  if (!m) return null;
  const minor = m[2] ?? m[3] ?? '0';
  return [Number(m[1]), Number(minor), minor.length];
}
// v20 (2026-12-16): dotless version shorthand — two digits mean major.minor (gpt-56 = 5.6, glm-53 = 5.3, kimi-k31 = 3.1),
// so gpt-52/53/54 read as 5.2/5.3/5.4 and fall under the floor instead of passing as major 52/53/54.
// Three or more dotless digits (grok-420) are not a version at all → null. Dotted/dashed forms go through ver() unchanged.
function verSmart(str) {
  const two = /^(\d)(\d)(?![\d.])/.exec(str);
  if (two) return [Number(two[1]), Number(two[2]), 1];
  if (/^\d{3,}/.test(str)) return null;
  return ver(str);
}
// version >= a.b, minor compared as a decimal fraction (4.20 < 4.7, 3.10 = 3.1)
const ge = (v, a, b) => !!v && (v[0] > a || (v[0] === a && v[1] * 10 >= b * 10 ** (v[2] || 1)));

// Claude version from the part after "claude": optional name words (opus/sonnet/haiku/fable/…), then the first numeric token.
// "-N.M" or "-N-M" (single-digit M not followed by a digit, so -20250514 dates are not a minor). No numeric token → null.
export function claudeVer(rest) {
  const m = /^(?:-[a-z]+)*-(\d+)(?:\.(\d+)|-(\d)(?![\d.]))?(?![\d.])/.exec(rest);
  if (!m) return null;
  const minor = m[2] ?? m[3] ?? '0';
  return [Number(m[1]), Number(minor), minor.length];
}

// total parameter size in billions, or null when the SKU states none
export function paramSizeB(s) {
  const m = /(?:^|[-_.:])(\d+(?:\.\d+)?)([bt])(?=$|[-_.:])/.exec(s);
  if (!m) return null;
  return Number(m[1]) * (m[2] === 't' ? 1000 : 1);
}

/** Returns the family name when the SKU is kept, or null when it is removed. */
export function whitelistFamily(sku) {
  const s = cleanSku(sku);
  const f = familyOf(s);
  if (!f) return null;
  if (/embed/.test(s)) return null;
  const size = paramSizeB(s);
  if (size !== null && size < 100) return null;
  const rest = s.slice(f.pos + f.key.length);
  switch (f.key) {
    case 'claude': return ge(claudeVer(rest), 4, 5) ? 'Claude' : null;
    case 'gemini': { const m = /^-(\d+(?:\.\d+)?)(?![\d])(?=-|$)/.exec(rest); return m && Number(m[1]) >= 3.8 ? 'Gemini' : null; }
    case 'gpt': { const m = /^-(\d.*)$/.exec(rest); return m && ge(verSmart(m[1]), 5, 5) ? 'GPT' : null; }
    case 'deepseek': return /^-v4[.-]1-flash(?![a-z0-9])/.test(rest) ? 'DeepSeek' : null; // v10: deepseek-v4-1-flash spelling (Sidrune, APIYI)
    case 'glm': { const m = /^-(\d.*)$/.exec(rest); return m && ge(verSmart(m[1]), 5, 3) ? 'GLM' : null; }
    case 'qwen': { const m = /^-?(\d+(?:\.\d+)?)/.exec(rest); if (!m) return null; const v = m[1].includes('.') || m[1].length < 2 ? Number(m[1]) : Number(m[1][0] + '.' + m[1].slice(1)); return v >= 4 ? 'Qwen' : null; } // qwen38 = 3.8 shorthand, below threshold
    case 'grok': {
      const h = /^-(\d+)-(\d)(?![\d.])/.exec(rest); // grok-4-7 style
      if (h) return Number(h[1] + '.' + h[2]) >= 4.7 ? 'Grok' : null;
      const v = /^-(\d.*)$/.exec(rest); // v20: grok-47 = 4.7 shorthand, grok-420 rejected via verSmart
      return v && ge(verSmart(v[1]), 4, 7) ? 'Grok' : null;
    }
    case 'kimi': { const m = /^-k(\d.*)$/.exec(rest); return m && ge(verSmart(m[1]), 3, 1) ? 'Kimi' : null; }
    default: return null;
  }
}

/** Filters rows in place-compatible fashion: returns kept rows with 系列 (values[0]) set to the whitelist family.
 *  Negative-price guard (user rule, 2026-12-16): a row whose input/output/cache price is negative is vendor
 *  interface garbage (e.g. smartagi $-597) and is dropped + counted on out.negSkipped; zero prices are kept
 *  (a 0x gift group may be genuinely free). Applies to fresh, stale-KV and manual rows alike. */
export function applyWhitelist(rows) {
  const out = [];
  let negSkipped = 0;
  const memo = new Map(); // v10: many rows share a SKU (one row per group/tier); whitelistFamily compiles ~20 regexes per call
  for (const r of rows) {
    let fam = memo.get(r.values[1]);
    if (fam === undefined) { fam = whitelistFamily(r.values[1]); memo.set(r.values[1], fam); }
    if (!fam) continue;
    if ((r.rawPrices || []).some(p => p !== '' && Number(p) < 0)) { negSkipped++; continue; }
    r.values[0] = fam;
    out.push(applyCanon(r));
  }
  out.negSkipped = negSkipped;
  return out;
}
