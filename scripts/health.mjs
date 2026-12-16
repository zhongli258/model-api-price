// Hourly availability: public sources only (New-API /api/perf-metrics for ~179 vendors +
// public status sources). Login-based sources from the CF version (KeKe Code, 华龙, Sidrune,
// 破晓, 橙苏打) need account tokens — NOT in this repo; they are reported as pending until
// wired via GitHub Actions secrets. Fragments merge into state/health-frags.json so the
// 7d/30d rolling rotation (1/6 and 1/24 of SKUs per hour, same as CF) accumulates.
// Env: ONLY=id,id (sample), FULL=1 (ignore rotation, fetch every SKU/window — first seed).
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { NEWAPI, WIN, ROT, SKIP, PER_GROUP, NOGROUP, hash, gkey, gridEnd } from '../src/health/conf.js';
import { runBatch } from '../src/health/newapi.js';
import { runSource, SOURCES } from '../src/health/sources.js';
import { STATE, DIST, readJSON, writeJSON, loadRows } from './build.mjs';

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
const plan = {};
for (const v of [...Object.keys(NEWAPI), 'chuanapi', 'tokenflow365', 'inferai', 'moonup', 'aimyria', 'openox', 'crab', 'uniapi', 'lingyun', 'spider']) {
  plan[v] = planOf(loadRows(v));
}
// manual-row vendors in the plan (chuanapi) have no state rows; their plan comes from manual rows via build state if present
if (!Object.keys(plan.chuanapi || {}).length) {
  const { default: MANUAL_ROWS_ALL } = await import('../src/manual_rows.js');
  plan.chuanapi = planOf(MANUAL_ROWS_ALL.filter(r => r.vendor === 'chuanapi'));
}

const frags = readJSON(join(STATE, 'health-frags.json'), {}); // {win: {key: fragString}}
for (const w of Object.keys(WIN)) frags[w] ||= {};
const healthStatus = { trigger: process.env.TRIGGER || 'manual', started_at: started.toISOString(), newapi: {}, sources: {} };

// --- New-API perf-metrics vendors
const vendors = Object.keys(NEWAPI).filter(v => !only || only.has(v));
let vi = 0;
await Promise.all(Array.from({ length: Math.min(8, vendors.length) }, async () => {
  while (vi < vendors.length) {
    const v = vendors[vi++];
    healthStatus.newapi[v] = {};
    for (const w of Object.keys(WIN)) {
      if (SKIP[w] && SKIP[w][v]) continue;
      const pg = PER_GROUP[w] && PER_GROUP[w][v];
      const jobs = [];
      for (const [sku, gks] of Object.entries(plan[v] || {})) {
        if (!FULL && ROT[w] > 1 && hash(v + '|' + sku) % ROT[w] !== hr % ROT[w]) continue;
        if (pg) { for (const g of gks) jobs.push([sku, [g], g]); } else jobs.push([sku, gks]);
      }
      if (!jobs.length) { healthStatus.newapi[v][w] = { ok: 0, fail: 0, n: 0 }; continue; }
      // chunk jobs so one vendor's requests stay polite (runBatch caps per-host parallelism at 4)
      let ok = 0, fail = 0, n = 0, err = null;
      for (let k = 0; k < jobs.length; k += 40) {
        const out = await runBatch({ v, w, jobs: jobs.slice(k, k + 40), pg: pg || undefined }, nowSec);
        const nl = out.indexOf('\n');
        const head = JSON.parse(out.slice(0, nl));
        ok += head.ok; fail += head.fail; n += head.n; err = err || head.err;
        const body = out.slice(nl + 1);
        if (body) for (const [k, v] of Object.entries(JSON.parse('{' + body + '}')))
          frags[w][k] = JSON.stringify(k) + ':' + JSON.stringify(v);
      }
      healthStatus.newapi[v][w] = { ok, fail, n, ...(err ? { err } : {}) };
    }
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
const counts = {};
for (const w of Object.keys(WIN)) counts[w] = Object.keys(frags[w] || {}).length;
const gen = new Date().toISOString();
const winBody = w => Object.values(frags[w] || {}).join(',');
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
