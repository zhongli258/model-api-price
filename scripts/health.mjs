// Hourly availability: public sources only (New-API /api/perf-metrics + public status sources).
// Login-based sources from the CF version (KeKe Code, 华龙, Sidrune, 破晓, 橙苏打) need account
// tokens — NOT in this repo; they are reported as pending until wired via GitHub Actions secrets.
// Fragments merge into state/health-frags.json so the 7d/30d rolling rotation (1/6 and 1/24 of
// SKUs per hour, same as CF) accumulates.
// Auto-discovery (2026-12-16): every registry vendor not already covered is probed once a day
// (cache: state/health-discovery.json) — New-API sites for anonymous /api/perf-metrics, Sub2API
// sites for public /api/v1/channel-groups/status. Hits join the hourly plan automatically, so
// new vendors get availability without code changes. Probe = 1 request per candidate per day.
// Env: ONLY=id,id (sample), FULL=1 (ignore rotation + re-probe all, fetch every SKU/window — seed).
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { NEWAPI, WIN, ROT, SKIP, PER_GROUP, NOGROUP, hash, gkey, gridEnd, UA } from '../src/health/conf.js';
import { runBatch, fetchText, parseSummary } from '../src/health/newapi.js';
import { runSource, SOURCES, channelGroupsStatus } from '../src/health/sources.js';
import { withCanonAgg } from '../src/health/canonagg.js';
import { STATE, DIST, readJSON, writeJSON, loadRows } from './build.mjs';
import { AUTO } from './registry.mjs';

const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map(s => s.trim()).filter(Boolean)) : null;
const FULL = process.env.FULL === '1';
const started = new Date();
const nowSec = Math.floor(started.getTime() / 1000);
const hr = Math.floor(nowSec / 3600);

// plan: vendor -> {sku: [gkeys]} from current price rows
function planOf(rows) {
  const p = {};
  for (const r of rows || []) {
    const sku = String(r.values[1]).replace(/`/g, '');
    const g = gkey(r.values[4]);
    const a = p[sku] || (p[sku] = []);
    if (!a.includes(g)) a.push(g);
  }
  return p;
}
const SPECIAL = ['chuanapi', 'tokenflow365', 'inferai', 'moonup', 'aimyria', 'openox', 'crab', 'uniapi', 'lingyun', 'spider', 'yomi',
  'kekecode', 'hualong', 'sidrune', 'poxiao', 'orangesoda'];
const plan = {};
for (const v of [...Object.keys(NEWAPI), ...SPECIAL]) plan[v] = planOf(loadRows(v));

// --- auto-discovery: probe uncovered registry vendors (daily, cached in state)
const discovery = readJSON(join(STATE, 'health-discovery.json'), {});
const discovered = {};   // id -> origin (New-API perf-metrics)
const discoveredCgs = {}; // id -> origin (Sub2API channel-groups/status)
let probedNow = 0;
{
  const covered = new Set([...Object.keys(NEWAPI), ...SPECIAL]);
  const candidates = AUTO.filter(v => !covered.has(v.id) && v.url && (!only || only.has(v.id)));
  const stale = candidates.filter(v => FULL || !discovery[v.id] || nowSec - (discovery[v.id].ts || 0) > 86400);
  const probeOne = async v => {
    const origin = new URL(v.url).origin;
    const kind = v.url.includes('/api/v1/model-plaza') ? 'sub2api' : v.url.includes('/api/pricing') ? 'newapi' : 'other';
    let status = 'none', summary = false;
    try {
      const get = async url => {
        const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(8000) });
        return { code: r.status, text: await r.text() };
      };
      if (kind === 'sub2api') {
        const r = await get(origin + '/api/v1/channel-groups/status');
        let d = null; try { d = JSON.parse(r.text).data; } catch {}
        status = d && Array.isArray(d.items) && d.items.length ? 'ok' : (r.code === 401 || r.code === 403 ? 'auth' : 'none');
      } else {
        plan[v.id] = planOf(loadRows(v.id));
        const sku = Object.keys(plan[v.id] || {})[0];
        if (!sku) { status = 'none'; }
        else {
          const r = await get(`${origin}/api/perf-metrics?model=${encodeURIComponent(sku)}&hours=24`);
          let d = null; try { d = JSON.parse(r.text).data; } catch {}
          status = d && (Array.isArray(d.groups) || d.summary || d.overall) ? 'ok'
            : (r.code === 401 || r.code === 403 || /login|unauthorized|未登录/i.test(r.text.slice(0, 300)) ? 'auth' : 'none');
          if (status === 'ok') { // summary endpoint = 1 request/vendor/window (model-wide) vs per-SKU
            try {
              const rs = await get(origin + '/api/perf-metrics/summary?hours=24');
              const ds = JSON.parse(rs.text).data;
              summary = !!(ds && Array.isArray(ds.models) && ds.models.length);
            } catch {}
          }
        }
      }
    } catch { status = 'err'; }
    discovery[v.id] = { status, kind, origin, summary, ts: nowSec };
    probedNow++;
  };
  let ci = 0;
  await Promise.all(Array.from({ length: Math.min(32, stale.length) }, async () => {
    while (ci < stale.length) await probeOne(stale[ci++]);
  }));
  for (const v of candidates) {
    const d = discovery[v.id];
    if (!d || d.status !== 'ok') continue;
    if (d.kind === 'sub2api') discoveredCgs[v.id] = d.origin; else discovered[v.id] = d.origin;
    if (!plan[v.id]) plan[v.id] = planOf(loadRows(v.id));
  }
  writeJSON(join(STATE, 'health-discovery.json'), discovery);
}
// manual-row vendors in the plan (chuanapi) have no state rows; their plan comes from manual rows via build state if present
if (!Object.keys(plan.chuanapi || {}).length) {
  const { default: MANUAL_ROWS_ALL } = await import('../src/manual_rows.js');
  plan.chuanapi = planOf(MANUAL_ROWS_ALL.filter(r => r.vendor === 'chuanapi'));
}

const frags = readJSON(join(STATE, 'health-frags.json'), {}); // {win: {key: fragString}}
for (const w of Object.keys(WIN)) frags[w] ||= {};
const healthStatus = { trigger: process.env.TRIGGER || 'manual', started_at: started.toISOString(), newapi: {}, sources: {} };

// --- New-API perf-metrics vendors (hardcoded conf + auto-discovered)
const vendors = [...Object.keys(NEWAPI), ...Object.keys(discovered)].filter(v => !only || only.has(v));
let vi = 0, vDone = 0;
await Promise.all(Array.from({ length: Math.min(24, vendors.length) }, async () => {
  while (vi < vendors.length) {
    const v = vendors[vi++];
    const vStart = Date.now();
    healthStatus.newapi[v] = {};
    for (const w of Object.keys(WIN)) {
      if (SKIP[w] && SKIP[w][v]) continue;
      if (discovered[v] && discovery[v] && discovery[v].summary) {
        // auto-discovered with summary endpoint: one request per window, model-wide values
        // (page falls back to vendor|sku|*); per-group detail stays for conf vendors only.
        try {
          const t = await fetchText(`${discovered[v]}/api/perf-metrics/summary?hours=${WIN[w].h}`, {}, false, 15000);
          const d = JSON.parse(t).data || {};
          const list = parseSummary(d, v, Object.keys(plan[v] || {}), w, nowSec);
          for (const f of list) { const k = JSON.parse(f.match(/^"(?:[^"\\]|\\.)*"/)[0]); frags[w][k] = f; }
          healthStatus.newapi[v][w] = { ok: 1, fail: 0, n: list.length, summary: true };
        } catch (e) { healthStatus.newapi[v][w] = { ok: 0, fail: 1, n: 0, summary: true, err: String(e && e.message || e).slice(0, 120) }; }
        continue;
      }
      const pg = PER_GROUP[w] && PER_GROUP[w][v];
      const jobs = [];
      for (const [sku, gks] of Object.entries(plan[v] || {})) {
        if (!FULL && ROT[w] > 1 && hash(v + '|' + sku) % ROT[w] !== hr % ROT[w]) continue;
        if (pg) { for (const g of gks) jobs.push([sku, [g], g]); } else jobs.push([sku, gks]);
      }
      if (!jobs.length) { healthStatus.newapi[v][w] = { ok: 0, fail: 0, n: 0 }; continue; }
      // chunk jobs so one vendor's requests stay polite (runBatch caps per-host parallelism at 4)
      let ok = 0, fail = 0, n = 0, err = null;
      for (let k = 0; k < jobs.length; k += 20) {
        // per-vendor deadline: a slow/dead site must not stall the hourly run (partial data kept,
        // remaining SKUs retry next hour; 24h window runs first so it wins the budget)
        const deadline = discovered[v] ? 90000 : 240000;
        if (Date.now() - vStart > deadline) { err = err || `vendor deadline ${deadline / 1000}s`; fail += jobs.length - k; break; }
        const out = await runBatch({ v, w, jobs: jobs.slice(k, k + 20), pg: pg || undefined, base: discovered[v], ms: discovered[v] ? 10000 : 25000 }, nowSec);
        const nl = out.indexOf('\n');
        const head = JSON.parse(out.slice(0, nl));
        ok += head.ok; fail += head.fail; n += head.n; err = err || head.err;
        const body = out.slice(nl + 1);
        if (body) for (const [k, v] of Object.entries(JSON.parse('{' + body + '}')))
          frags[w][k] = JSON.stringify(k) + ':' + JSON.stringify(v);
      }
      healthStatus.newapi[v][w] = { ok, fail, n, ...(err ? { err } : {}) };
    }
    healthStatus.newapi[v].ms = Date.now() - vStart;
    if (++vDone % 50 === 0) console.log(`health vendors ${vDone}/${vendors.length} ${Math.round((Date.now() - started) / 1000)}s`);
  }
}));

// --- public status sources
const SRC_PLAN = { spider: 'spider', lingyun: 'lingyun', crab: 'crab', uniapi: 'uniapi', tokenflow365: 'tokenflow365',
  inferai: 'inferai', moonup: 'moonup', aimyria: 'aimyria', chuanapi24: 'chuanapi', chuanapi7d: 'chuanapi',
  chuanapi30d: 'chuanapi', openox24: 'openox', openox7d: 'openox', openox30d: 'openox', ztest: ['openox', 'yomi'] };
for (const name of Object.keys(SOURCES)) {
  if (only && !only.has(name) && !only.has(SRC_PLAN[name])) continue;
  const pv = SRC_PLAN[name];
  const p = Array.isArray(pv) ? Object.fromEntries(pv.map(v => [v, plan[v] || planOf(loadRows(v))])) : (plan[pv] || {});
  const out = await runSource(name, p, nowSec);
  const nl = out.indexOf('\n');
  const head = JSON.parse(out.slice(0, nl));
  healthStatus.sources[name] = head.ok ? { ok: true, n: head.n } : { ok: false, err: head.err };
  const body = out.slice(nl + 1);
  if (body) for (const seg of body.split('\u0002')) {
    const i = seg.indexOf('\u0003');
    if (i <= 0) continue;
    const w = seg.slice(0, i);
    frags[w] ||= {};
    for (const [k, v] of Object.entries(JSON.parse('{' + seg.slice(i + 1) + '}')))
      frags[w][k] = JSON.stringify(k) + ':' + JSON.stringify(v);
  }
}
// --- auto-discovered Sub2API channel-groups/status vendors
for (const [v, origin] of Object.entries(discoveredCgs)) {
  if (only && !only.has(v)) continue;
  try {
    const { segs, info } = await channelGroupsStatus(v, origin, plan[v] || {}, nowSec);
    let n = 0;
    for (const [w, list] of Object.entries(segs)) {
      frags[w] ||= {};
      for (const f of list) { const k = JSON.parse(f.match(/^"(?:[^"\\]|\\.)*"/)[0]); frags[w][k] = f; n++; }
    }
    healthStatus.sources[v] = { ok: true, n, groups: info.groups };
  } catch (e) { healthStatus.sources[v] = { ok: false, err: String(e && e.message || e).slice(0, 160) }; }
}
healthStatus.discovery = { probed: probedNow, perf_ok: Object.keys(discovered).length, cgs_ok: Object.keys(discoveredCgs).length,
  auth: Object.values(discovery).filter(d => d.status === 'auth').length,
  none: Object.values(discovery).filter(d => d.status === 'none').length,
  err: Object.values(discovery).filter(d => d.status === 'err').length };
// login-based sources: pending until Actions secrets are wired (never commit tokens)
for (const name of ['kekecode', 'hualong', 'sidrune', 'poxiao', 'orangesoda']) {
  healthStatus.sources[name] = { ok: false, pending: true, err: '未接入 · 等待保存登录（GitHub Actions secrets）' };
}

writeJSON(join(STATE, 'health-frags.json'), frags);
writeJSON(join(STATE, 'health-status.json'), healthStatus);

// --- assemble dist/data/health*.json (same shape the page lazy-loads)
mkdirSync(join(DIST, 'data'), { recursive: true });
const grid = {};
for (const [w, c] of Object.entries(WIN)) grid[w] = { n: c.n, s: c.s, e: gridEnd(w, nowSec) };
grid['90m'] = { n: 18, s: 300 }; grid['?'] = { n: 24, s: 3600, e: gridEnd('24h', nowSec) };
const bodies = {}; // frags + canon-model aggregates (vendor|@canon|* fallback keys)
for (const w of Object.keys(WIN)) bodies[w] = withCanonAgg(frags[w] || {});
const counts = {};
for (const w of Object.keys(WIN)) counts[w] = Object.keys(bodies[w]).length;
const gen = new Date().toISOString();
const winBody = w => Object.values(bodies[w]).join(',');
for (const w of Object.keys(WIN)) {
  writeFileSync(join(DIST, 'data', `health-${w}.json`),
    `{"v":2,"generated_at":"${gen}","grid":${JSON.stringify(grid)},"nogroup":${JSON.stringify(NOGROUP)},"counts":${JSON.stringify(counts)},"d":{${JSON.stringify(w)}:{${winBody(w)}}}}`);
}
writeFileSync(join(DIST, 'data', 'health.json'),
  `{"v":2,"generated_at":"${gen}","grid":${JSON.stringify(grid)},"nogroup":${JSON.stringify(NOGROUP)},"counts":${JSON.stringify(counts)},"d":{` +
  Object.keys(WIN).map(w => `${JSON.stringify(w)}:{${winBody(w)}}`).join(',') + '}}');

// patch dist/status.json health section + refresh state copy inside dist
const statusPath = join(DIST, 'status.json');
const status = readJSON(statusPath);
if (status) { status.health = healthStatus; writeJSON(statusPath, status); }
if (existsSync(STATE)) cpSync(STATE, join(DIST, 'state'), { recursive: true });

const okVendors = Object.values(healthStatus.newapi).filter(ws => Object.values(ws).some(x => x.ok > 0)).length;
console.log(`health done: newapi vendors with data ${okVendors}/${vendors.length}, frags ${JSON.stringify(counts)}, sources ok ${Object.values(healthStatus.sources).filter(s => s.ok).length}/${Object.keys(healthStatus.sources).length}`);
