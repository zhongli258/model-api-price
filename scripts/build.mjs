// Build dist/ (static site + data shards + status) from state/rows/*.json + manual rows.
// Mirrors the Cloudflare Worker's merge/flag/shard logic (src/index.js pMerge/pFlagUnit)
// without the Free-plan CPU splitting: one Node process does it all.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, cpSync, rmSync} from 'node:fs';
import { join, dirname} from 'node:path';
import { fileURLToPath} from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import HEADERS from '../src/headers.js';
import MANUAL_ROWS_ALL from '../src/manual_rows.js';
import { applyWhitelist} from '../src/lib/whitelist.js';
import { identOf} from '../src/lib/common.js';
import { KNOWN_CANON} from '../src/lib/known_canon.js';
import { AUTO, NAMES, MANUAL, BLOCKED} from './registry.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const STATE = join(ROOT, 'state');
export const DIST = join(ROOT, 'dist');
export const shanghaiDate = (d = new Date()) => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
export const shanghaiTime = (d = new Date()) => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' (UTC+8)';
export const readJSON = (p, dflt = null) => { try { return JSON.parse(readFileSync(p, 'utf8'));} catch { return dflt;}};
export const writeJSON = (p, v) => { mkdirSync(dirname(p), { recursive: true}); writeFileSync(p, JSON.stringify(v));};

export function loadRows(id) {
  try {
    const r = JSON.parse(gunzipSync(readFileSync(join(STATE, 'rows', id + '.json.gz'))).toString('utf8'));
    return Array.isArray(r) ? r : null;
  } catch { return null; }
}
export function saveRows(id, rows) {
  mkdirSync(join(STATE, 'rows'), { recursive: true });
  writeFileSync(join(STATE, 'rows', id + '.json.gz'), gzipSync(JSON.stringify(rows), { level: 6 }));
}

function summarize(rows) {
const mins = {}; let unpriced = 0; const cheap = [];
for (const r of rows) {
const n = r.rawPrices[0] === ''? NaN: Number(r.rawPrices[0]);
if (!Number.isFinite(n)) { unpriced++; continue;}
cheap.push(n);
if (r.priceClass!== 'USD' && r.priceClass!== 'CNY') continue;
const key = identOf(r) + '\u0001' + r.priceClass;
if (!(key in mins) || n < mins[key]) mins[key] = n;
}
cheap.sort((a, b) => a - b);
const canons = {};
for (const r of rows) {
if (!r.canon) continue;
const c = canons[r.canon] || (canons[r.canon] = { f: r.values[0], k: r.canonKey, n: 0, s: []});
c.n++;
if (c.s.length < 60 &&!c.s.includes(r.values[1])) c.s.push(r.values[1]);
}
let host = '', vname = '';
if (rows.length) {
const m = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/.exec(rows[0].values[2] || '');
if (m) { vname = m[1].trim(); try { host = new URL(m[2]).hostname.toLowerCase().replace(/^www\./, '');} catch {}}
}
const note0 = rows.length? String(rows[0].values[8] || '').replace(/^\u3010[^\u3011]*\u3011/, ''): '';
const meta = rows.length? [rows[0].values[2], rows[0].values[9], rows[0].values[10], note0.split('（')[0]]: ['', '', '', ''];
return { mins, unpriced, count: rows.length, canons, cheap: cheap.slice(0, 30), host, vname, meta};
}

function newCanonModels(perVendor) {
const agg = new Map();
for (const [id, canons] of perVendor) for (const [name, c] of Object.entries(canons || {})) {
if (KNOWN_CANON.has(name)) continue;
const a = agg.get(name) || { name, family: c.f, vendors: [], skus: []};
if (!a.vendors.includes(id)) a.vendors.push(id);
for (const sku of c.s || []) if (a.skus.length < 6 &&!a.skus.includes(sku)) a.skus.push(sku);
agg.set(name, a);
}
const known = [...KNOWN_CANON];
return [...agg.values()].map(a => {
const base = known.filter(k => a.name.startsWith(k + ' ')).sort((x, y) => y.length - x.length)[0];
return base? {...a, maybe_variant_of: base}: a;
}).sort((x, y) => x.family.localeCompare(y.family) || x.name.localeCompare(y.name));
}

function sortRows(rows) {
const num = r => (r.rawPrices[0] === ''? null: Number(r.rawPrices[0]));
const vo = new Map(); for (const r of rows) if (!vo.has(r.vendor)) vo.set(r.vendor, vo.size);
return rows.map((r, i) => [r, i]).sort((a, b) => {
const dv = vo.get(a[0].vendor) - vo.get(b[0].vendor); if (dv) return dv;
const x = num(a[0]), y = num(b[0]);
if (x === null && y === null) return a[1] - b[1];
if (x === null) return 1; if (y === null) return -1;
return x - y || a[1] - b[1];
}).map(p => p[0]);
}

// slim row tuple, identical encoding to the CF version (page decodes it)
const encode = list => list.map(r => {
const note = String(r.values[8] || '').replace(/^\u3010[^\u3011]*\u3011/, '');
const m = /（([^）]*)）/.exec(note);
return [r.values[1], r.values[3], r.values[4], m? m[1]: '\u0001' + note,
r.rawPrices, r.priceClass, r.vendor, r.canonKey, r.lowest? 1: 0];
});

export function buildDist({ trigger = 'manual', started = new Date(), vendorStatus = null} = {}) {
const MANUAL_ROWS = applyWhitelist(JSON.parse(JSON.stringify(MANUAL_ROWS_ALL)));
const prevStatus = readJSON(join(STATE, 'status-vendors.json'), {});
const status = { trigger, started_at: started.toISOString(), started_at_local: shanghaiTime(started), vendors: {}};
const gmins = {}; let total = 0, unpriced = 0;
const canonAgg = {}; const vendorIndex = []; const cheap = []; const perVendor = [];
const allRows = [];

const autoById = new Map(AUTO.map(v => [v.id, v]));
const addVendor = (id, rows, fresh) => {
const sm = summarize(rows);
// Vendor cell must be a link: Sub2API batch rows carry only the vendor id in
// values[2] (no markdown label), so synthesize [name](https://host/) from the
// registry module's pricing/plaza URL. Also fixes host (was the id fallback).
if (!/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(sm.meta[0] || '')) {
try {
const host = new URL(autoById.get(id)?.url).hostname.toLowerCase().replace(/^www\./, '');
if (host) { sm.meta[0] = `[${NAMES[id] || id}](https://${host}/)`; sm.host = host;}
} catch {}
}
for (const [k, n] of Object.entries(sm.mins)) if (!(k in gmins) || n < gmins[k]) gmins[k] = n;
total += sm.count; unpriced += sm.unpriced;
if (sm.cheap) cheap.push(...sm.cheap);
perVendor.push([id, sm.canons]);
const ckeys = [];
for (const [label, c] of Object.entries(sm.canons)) {
if (!c.k) continue;
ckeys.push(c.k);
const a = canonAgg[c.k] || (canonAgg[c.k] = { label, family: c.f, rows: 0, skus: []});
a.rows += c.n || 0;
for (const sku of c.s || []) if (a.skus.length < 400 &&!a.skus.includes(sku)) a.skus.push(sku);
}
vendorIndex.push({ id, name: NAMES[id] || id, host: sm.host || id, rows: sm.count, canons: ckeys, meta: sm.meta});
for (const r of rows) allRows.push(r);
return sm;
};

for (const v of AUTO) {
const id = v.id;
const vs = vendorStatus && vendorStatus[id];
const prev = prevStatus[id] || {};
let rows = loadRows(id);
if (rows) rows = applyWhitelist(rows); // stale rows may predate rule changes; idempotent
if (BLOCKED[id]) {
status.vendors[id] = {...prev, name: NAMES[id], mode: 'manual', error: BLOCKED[id], rows: rows? rows.length: (prev.rows?? 0)};
} else if (vs) {
status.vendors[id] = vs;
if (rows) status.vendors[id].rows = rows.length;
} else {
status.vendors[id] = {...prev, name: NAMES[id], mode: 'auto', ok:!!rows, rows: rows? rows.length: 0, stale:!rows || undefined};
}
if (rows && rows.length) addVendor(id, rows);
}
// manual snapshot vendors (initapi included, untouched — rows migrate as-is)
const manualByVendor = {};
for (const r of MANUAL_ROWS) (manualByVendor[r.vendor] ||= []).push(r);
for (const [id, reason] of Object.entries(MANUAL)) {
const rows = manualByVendor[id] || [];
status.vendors[id] = { name: NAMES[id], mode: 'manual', ok: true, reason, rows: rows.length,
last_verified: rows.reduce((a, r) => (r.last_verified > a? r.last_verified: a), '2026-11-27')};
if (rows.length) addVendor(id, rows);
}

// lowest flags ($ and ¥ classes separate, never merged)
for (const r of allRows) {
const n = r.rawPrices[0] === ''? NaN: Number(r.rawPrices[0]);
const key = identOf(r) + '\u0001' + r.priceClass;
r.lowest = Number.isFinite(n) && (r.priceClass === 'USD' || r.priceClass === 'CNY') && gmins[key] === n;
}

status.total_rows = total; status.unpriced_rows = unpriced;
status.canon_models = Object.keys(canonAgg).length;
status.known_canon_models = KNOWN_CANON.size;
status.new_canon_models = newCanonModels(perVendor);
status.failed_vendors = Object.entries(status.vendors).filter(([, v]) => v.mode === 'auto' &&!v.ok).map(([id]) => id);

// shard grouping: canonical models bin-packed by family, ~9k rows/shard, <=24 shards (same as CF)
const canonList = Object.entries(canonAgg).map(([key, a]) => ({ key,...a}))
.sort((a, b) => a.family.localeCompare(b.family) || b.rows - a.rows);
const shardGroups = [];
for (const c of canonList) {
let g = shardGroups.filter(x => x.family === c.family && x.rows + c.rows <= 9000).sort((a, b) => a.rows - b.rows)[0];
if (!g) { g = { family: c.family, rows: 0, keys: []}; shardGroups.push(g);}
g.rows += c.rows; g.keys.push(c.key);
}
while (shardGroups.length > 24) {
shardGroups.sort((a, b) => a.rows - b.rows);
const [a, b] = [shardGroups[0], shardGroups[1]];
b.rows += a.rows; b.keys.push(...a.keys); b.family = b.family === a.family? b.family: 'Mixed';
shardGroups.shift();
}
const shardOf = {};
shardGroups.forEach((g, gi) => g.keys.forEach(k => { shardOf[k] = gi;}));
cheap.sort((a, b) => a - b);
const threshold = cheap.length? cheap[Math.min(cheap.length - 1, 4000)]: Infinity;

const finished = new Date();
const gen = Date.now();
const canonIdxOf = new Map(canonList.map((c, i) => [c.key, i]));
const index = {
v: 3, gen, headers: HEADERS,
generated_at: finished.toISOString(), generated_at_local: shanghaiTime(finished),
totalRows: total, unpricedRows: unpriced, vendorCount: vendorIndex.length, canonCount: canonList.length,
canons: canonList.map(c => ({ key: c.key, label: c.label, family: c.family, rows: c.rows, shard: shardOf[c.key],
skus: c.skus.map(s => String(s).replace(/^`|`$/g, ''))})),
vendors: vendorIndex.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
.map(v => ({...v, canons: v.canons.map(k => canonIdxOf.get(k)).filter(i => i!== undefined)})),
shards: shardGroups.map(g => ({ rows: g.rows})),
threshold,
};

// write dist (preserve health files from previous build)
const healthKeep = {};
for (const f of ['health.json', 'health-24h.json', 'health-7d.json', 'health-30d.json']) {
const p = join(DIST, 'data', f);
if (existsSync(p)) healthKeep[f] = readFileSync(p);
}
rmSync(DIST, { recursive: true, force: true});
mkdirSync(join(DIST, 'data'), { recursive: true});
cpSync(join(ROOT, 'site', 'index.html'), join(DIST, 'index.html'));
writeJSON(join(DIST, 'data', 'index.json'), index);

const byShard = shardGroups.map(() => []);
for (const r of allRows) byShard[shardOf[r.canonKey]?? 0].push(r);
let bytes = 0;
byShard.forEach((list, gi) => {
const body = JSON.stringify({ tupleSegments: [encode(sortRows(list))]});
writeFileSync(join(DIST, 'data', `shard-${gi}.json`), body);
bytes += body.length;
});
// top shard: cheapest rows for the default view (per-vendor cap 20, same rule as CF)
const perVendorTop = new Map();
for (const r of allRows) {
const n = Number(r.rawPrices[0]);
if (r.rawPrices[0] === '' ||!Number.isFinite(n) || n > threshold) continue;
const a = perVendorTop.get(r.vendor) || [];
a.push(r); perVendorTop.set(r.vendor, a);
}
const top = [...perVendorTop.values()].flatMap(a =>
a.sort((x, y) => Number(x.rawPrices[0]) - Number(y.rawPrices[0])).slice(0, 20))
.sort((x, y) => Number(x.rawPrices[0]) - Number(y.rawPrices[0]));
const topBody = JSON.stringify({ tupleSegments: [encode(top)]});
writeFileSync(join(DIST, 'data', 'shard-top.json'), topBody);

for (const [f, buf] of Object.entries(healthKeep)) writeFileSync(join(DIST, 'data', f), buf);

status.finished_at = finished.toISOString();
status.data_updated_at = finished.toISOString();
status.shards = shardGroups.length;
status.top_rows = top.length;
status.top_bytes = topBody.length;
status.bytes = bytes;
const healthStatus = readJSON(join(STATE, 'health-status.json'));
if (healthStatus) status.health = healthStatus;
writeJSON(join(DIST, 'status.json'), status);
writeJSON(join(STATE, 'status-vendors.json'), status.vendors);

// state travels with the published branch so the next Actions run can keep stale rows
if (existsSync(STATE)) cpSync(STATE, join(DIST, 'state'), { recursive: true});
return { status, index, topRows: top.length};
}

if (import.meta.url === `file://${process.argv[1]}`) {
const { status} = buildDist({ trigger: process.env.TRIGGER || 'manual'});
console.log(`built: ${Object.keys(status.vendors).length} vendors, ${status.total_rows} rows, ${status.shards} shards, top ${status.top_rows} rows/${status.top_bytes}B, failed ${status.failed_vendors.length}`);
}
