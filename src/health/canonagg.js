// Canon-model availability fallback (2026-12-16): rows whose exact SKU has no perf data
// (thinking/effort/channel-prefix/date variants of a model the vendor does report) used to
// show 「—」 even when the same canonical model had data under a variant SKU. At health-file
// write time we aggregate each vendor's entries per canonical model (canonOf key, the same
// 口径 as the page's 规范模型组) into `vendor|@<canonKey>|*` frags; the page tries that key
// only after every exact-SKU key misses. Model-wide values only — never another model's or
// another vendor's data. Means are unweighted (frags carry no request counts); per SKU the
// model-wide `*` entry wins over its per-group entries so a SKU is never double-counted.
import { entry, frag } from './conf.js';
import { canonOf } from '../lib/canon.js';

function meanEntry(list) {
  const mean = i => {
    const vs = list.map(e => e[i]).filter(x => x != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
  };
  let cells = null;
  const withCells = list.filter(e => Array.isArray(e[5]));
  if (withCells.length) {
    const n = Math.max(...withCells.map(e => e[5].length));
    cells = Array.from({ length: n }, (_, i) => {
      const vs = withCells.map(e => e[5][i]).filter(x => x != null);
      return vs.length ? Math.round(vs.reduce((a, b) => a + b, 0) / vs.length * 10) / 10 : null;
    });
    if (!cells.some(x => x != null)) cells = null;
  }
  const flags = 1 | (list.every(e => e[3] & 2) ? 2 : 0); // model-wide; low-sample only if every contributor is
  const e = Math.max(...list.map(x => x[4] || 0));
  return entry(mean(0), mean(1), mean(2), flags, e, cells);
}

// fragMap: {key: fragString} for one window → {`vendor|@canonKey|*`: fragString}
export function canonAggFrags(fragMap) {
  const byCanon = new Map(); // vendor|@canon → Map(sku → {star, groups[]})
  for (const [k, f] of Object.entries(fragMap || {})) {
    if (k.startsWith('z:')) continue; // third-party monitor: never mixed into site-reported aggregates
    const i1 = k.indexOf('|'), i2 = k.lastIndexOf('|');
    if (i1 < 0 || i2 <= i1) continue;
    const vendor = k.slice(0, i1), sku = k.slice(i1 + 1, i2), group = k.slice(i2 + 1);
    if (!sku || sku === '*' || sku.startsWith('@')) continue; // group-wide / already-aggregate keys
    let e;
    try { e = JSON.parse('{' + f + '}')[k]; } catch { continue; }
    if (!Array.isArray(e) || (e[0] == null && e[1] == null)) continue;
    const ck = vendor + '|@' + canonOf(sku).key;
    if (!byCanon.has(ck)) byCanon.set(ck, new Map());
    const bySku = byCanon.get(ck);
    if (!bySku.has(sku)) bySku.set(sku, { star: null, groups: [] });
    const slot = bySku.get(sku);
    if (group === '*') slot.star = e; else slot.groups.push(e);
  }
  const out = {};
  for (const [ck, bySku] of byCanon) {
    const perSku = [...bySku.values()].map(s => s.star || meanEntry(s.groups));
    const agg = meanEntry(perSku);
    agg[5] = null; // no strip series on aggregates: ~9k extra keys must not bloat the lazy health file
    if (agg[0] == null && agg[1] == null) continue;
    const key = ck + '|*';
    out[key] = frag(key, agg);
  }
  return out;
}

// fragMap + its canon aggregates, as one map for writing a health file body
export function withCanonAgg(fragMap) {
  return { ...(fragMap || {}), ...canonAggFrags(fragMap) };
}
