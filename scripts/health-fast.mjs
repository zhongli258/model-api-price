// Fast lane availability (5-min cron): only vendors with a 1-request summary endpoint
// (auto-discovered summary sites + hardcoded New-API conf sites + ChuanAPI), 24h window only.
// Model-wide values (vendor|sku|* keys); per-group detail stays with the hourly lane.
// Failures skip and keep the previous value; next run is 5 minutes later anyway.
// Modes:
//   node scripts/health-fast.mjs            fetch + overlay into state/health-frags.json,
//                                           rewrite dist/data/health-24h.json, save the
//                                           fresh frags to state/health-fast.json
//   node scripts/health-fast.mjs --apply D  merge state/health-fast.json into publish dir D
//                                           (D/state/health-frags.json + D/data/health-24h.json)
//                                           — used by publish-fast.sh on the freshest gh-pages
//                                           tree so a concurrent hourly/prices publish is
//                                           never clobbered with a stale snapshot.
// Env: ONLY=id,id (sample).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { NEWAPI, WIN, NOGROUP, UA, gridEnd } from '../src/health/conf.js';
import { fetchText, parseSummary } from '../src/health/newapi.js';
import { withCanonAgg } from '../src/health/canonagg.js';
import { STATE, DIST, readJSON, writeJSON, loadRows } from './build.mjs';
import { AUTO } from './registry.mjs';

const w = '24h';
const fragKey = f => JSON.parse(f.match(/^"(?:[^"\\]|\\.)*"/)[0]);

function writeHealth24(dir, frags24, gen, countsExtra = {}) {
  const nowSec = Math.floor(Date.parse(gen) / 1000);
  const grid = {};
  for (const [ww, c] of Object.entries(WIN)) grid[ww] = { n: c.n, s: c.s, e: gridEnd(ww, nowSec) };
  grid['90m'] = { n: 18, s: 300 }; grid['?'] = { n: 24, s: 3600, e: gridEnd('24h', nowSec) };
  const body = withCanonAgg(frags24); // + vendor|@canon|* fallback keys
  const counts = { ...countsExtra, '24h': Object.keys(body).length };
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'data', 'health-24h.json'),
    `{"v":2,"generated_at":"${gen}","grid":${JSON.stringify(grid)},"nogroup":${JSON.stringify(NOGROUP)},"counts":${JSON.stringify(counts)},"d":{"24h":{${Object.values(body).join(',')}}}}`);
  return counts;
}

if (process.argv[2] === '--apply') {
  const dir = process.argv[3];
  const fast = readJSON(join(STATE, 'health-fast.json'));
  if (!fast || !fast.frags) { console.error('no state/health-fast.json to apply'); process.exit(1); }
  const fragsPath = join(dir, 'state', 'health-frags.json');
  const frags = readJSON(fragsPath, {});
  frags[w] ||= {};
  Object.assign(frags[w], fast.frags); // fast values win for their keys; everything else untouched
  writeJSON(fragsPath, frags);
  writeJSON(join(dir, 'state', 'health-fast.json'), fast);
  // merge discovery cache back so fast-lane probes persist (newer entry per vendor wins)
  const localDisc = readJSON(join(STATE, 'health-discovery.json'), {});
  const discPath = join(dir, 'state', 'health-discovery.json');
  const disc = readJSON(discPath, {});
  const stamp = e => Math.max(e?.ts || 0, e?.fastTs || 0);
  for (const [id, e] of Object.entries(localDisc))
    if (!disc[id] || stamp(e) >= stamp(disc[id])) disc[id] = e;
  writeJSON(discPath, disc);
  const prev = readJSON(join(dir, 'data', 'health-24h.json'), {});
  const counts = writeHealth24(dir, frags[w], fast.generated_at, prev.counts || {});
  console.log(`apply: merged ${Object.keys(fast.frags).length} fast frags, health-24h now ${counts['24h']} entries`);
  process.exit(0);
}

const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map(s => s.trim()).filter(Boolean)) : null;
const started = new Date();
const nowSec = Math.floor(started.getTime() / 1000);

// targets: discovered summary sites + conf New-API sites (summary tried, failure = skip) + ChuanAPI
const discovery = readJSON(join(STATE, 'health-discovery.json'), {});

// Self-discovery: the cache is normally written by the hourly lane, but on a cold start
// (cache absent from gh-pages state, or hourly hasn't run since discovery shipped) the
// fast lane would only cover conf sites. Probe summary endpoints ourselves for newapi
// candidates with no fresh entry. Results carry fastTs and keep the hourly `ts` untouched
// (0 if none) so the hourly lane still does its full probe (per-SKU fallback, Sub2API)
// on schedule; a summary miss here is 'unknown', not 'none'. Probe phase is time-boxed;
// leftovers retry next cycle.
{
  const covered = new Set([...Object.keys(NEWAPI), 'chuanapi']);
  const cands = AUTO.filter(v => {
    if (!v.url || covered.has(v.id) || (only && !only.has(v.id))) return false;
    if (v.url.includes('/api/v1/model-plaza')) return false; // Sub2API: hourly lane's job
    const d = discovery[v.id];
    if (d && d.status === 'ok' && d.summary) return false; // already a target
    return !d || Math.max(d.ts || 0, d.fastTs || 0) < nowSec - 86400;
  });
  if (cands.length) {
    const deadline = Date.now() + 150000;
    let ci = 0, probed = 0, hits = 0;
    await Promise.all(Array.from({ length: Math.min(24, cands.length) }, async () => {
      while (ci < cands.length && Date.now() < deadline) {
        const v = cands[ci++];
        const origin = new URL(v.url).origin;
        const kind = v.url.includes('/api/pricing') ? 'newapi' : 'other';
        let ok = false;
        try {
          const r = await fetch(origin + '/api/perf-metrics/summary?hours=24',
            { headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(8000) });
          const d = JSON.parse(await r.text()).data;
          ok = !!(d && Array.isArray(d.models) && d.models.length);
        } catch {}
        const prev = discovery[v.id] || {};
        discovery[v.id] = ok
          ? { status: 'ok', kind, origin, summary: true, ts: prev.ts || 0, fastTs: nowSec }
          : { status: prev.status && prev.status !== 'ok' ? prev.status : 'unknown', kind, origin, summary: false, ts: prev.ts || 0, fastTs: nowSec };
        probed++; if (ok) hits++;
      }
    }));
    writeJSON(join(STATE, 'health-discovery.json'), discovery);
    console.log(`health-fast discovery: probed ${probed}/${cands.length} candidates, ${hits} summary hits`);
  }
}
const targets = {};
for (const [id, d] of Object.entries(discovery))
  if (d.status === 'ok' && d.summary && d.origin) targets[id] = d.origin;
for (const [id, origin] of Object.entries(NEWAPI)) targets[id] ||= origin;
targets.chuanapi ||= 'https://chuanapi.com';
const ids = Object.keys(targets).filter(id => !only || only.has(id));

const skusOf = id => {
  const rows = loadRows(id);
  if (rows) return [...new Set(rows.map(r => String(r.values[1]).replace(/`/g, '')))];
  return [];
};
let manualSkus = null;
const fresh = {};
let okV = 0, failV = 0, emptyV = 0;
let vi = 0;
await Promise.all(Array.from({ length: Math.min(48, ids.length) }, async () => {
  while (vi < ids.length) {
    const id = ids[vi++];
    try {
      let skus = skusOf(id);
      if (!skus.length && id === 'chuanapi') {
        if (!manualSkus) {
          const { default: MANUAL_ROWS_ALL } = await import('../src/manual_rows.js');
          manualSkus = [...new Set(MANUAL_ROWS_ALL.filter(r => r.vendor === 'chuanapi').map(r => String(r.values[1]).replace(/`/g, '')))];
        }
        skus = manualSkus;
      }
      if (!skus.length) { emptyV++; continue; }
      const t = await fetchText(`${targets[id]}/api/perf-metrics/summary?hours=24`, {}, false, 8000);
      const list = parseSummary(JSON.parse(t).data || {}, id, skus, w, nowSec);
      if (!list.length) { emptyV++; continue; }
      for (const f of list) fresh[fragKey(f)] = f;
      okV++;
    } catch { failV++; } // keep previous value; retry next cycle
  }
}));

const gen = new Date().toISOString();
writeJSON(join(STATE, 'health-fast.json'),
  { generated_at: gen, vendors_ok: okV, vendors_fail: failV, vendors_empty: emptyV, frags: fresh });

// local overlay so dist/ is consistent for local preview; the publish step re-applies
// onto the freshest gh-pages tree (see publish-fast.sh)
const frags = readJSON(join(STATE, 'health-frags.json'), {});
frags[w] ||= {};
Object.assign(frags[w], fresh);
writeJSON(join(STATE, 'health-frags.json'), frags);
const countsExtra = {};
for (const ww of Object.keys(WIN)) if (ww !== w) countsExtra[ww] = Object.keys(frags[ww] || {}).length;
const counts = writeHealth24(DIST, frags[w], gen, countsExtra);
console.log(`health-fast: ${okV} vendors updated, ${failV} failed, ${emptyV} empty/no-rows, ${Object.keys(fresh).length} fresh frags, health-24h ${counts['24h']} entries, ${((Date.now() - started) / 1000).toFixed(1)}s`);
