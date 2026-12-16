// v19: New-API /api/perf-metrics?model=X&hours=H → per-group (and model-wide) entries. One batch = one vendor × one window.
import { WIN, NEWAPI, PERF_PATH, gridEnd, cells, entry, frag, LOW_BUCKETS, PER_HOST, FETCH_MS, UA } from './conf.js';
import { canonOf } from '../lib/canon.js';

// CPU: a 7d/30d response is 50 KB–2.5 MB, >90 % of it the per-bucket "series" arrays. They are cut out with one regex pass
// (replaced by an index) before JSON.parse, and only the series of groups we need are scanned for (ts, success_rate) pairs.
const SER_RE = /"series":\[([^\]]*)\]/g;
const PAIR_RE = /"ts":(\d+)[^{}]*?"success_rate":(-?[0-9.]+(?:e-?\d+)?|null)/g;
export function parseFast(t) {
  const store = [];
  const sk = t.replace(SER_RE, (m, a) => { store.push(a); return '"series":' + (store.length - 1); });
  const j = JSON.parse(sk);
  return { d: j && j.data, store };
}
function pairsOf(x, store) {
  if (x == null) return [];
  if (Array.isArray(x)) return x.filter(y => y.success_rate != null).map(y => [y.ts, y.success_rate]);
  const s = store[x]; const out = []; if (!s) return out;
  PAIR_RE.lastIndex = 0; let m;
  while ((m = PAIR_RE.exec(s))) if (m[2] !== 'null') out.push([Number(m[1]), Number(m[2])]);
  return out;
}
export function parsePerf(d, v, sku, w, gks, nowSec, store = []) {
  const { h, n, s } = WIN[w];
  const e = gridEnd(w, nowSec);
  const out = [];
  if (!d) return out;
  const groups = Array.isArray(d.groups) ? d.groups : [];
  const want = new Set(gks);
  const seen = new Set();
  const picks = [];
  for (const g of groups) {
    if (!want.has(g.group)) continue;
    if (g.success_rate == null && !g.avg_ttft_ms) continue;
    if (g.request_count === 0) continue; // v19c: EasyAPI reports 0 % / 0 ms for no traffic
    seen.add(g.group);
    picks.push([`${v}|${sku}|${g.group}`, pairsOf(g.series, store), g, 0]);
  }
  const sm = d.summary || d.overall; // v19c: EasyAPI names the model-wide block "overall" (its series inside it)
  if (sm && sm.request_count !== 0 && (sm.success_rate != null || sm.avg_ttft_ms) && gks.some(g => !seen.has(g))) picks.push([`${v}|${sku}|*`, pairsOf(d.summary ? d.series : sm.series, store), sm, 1]);
  // does the site keep the whole window? earliest bucket among the series we read (91Token / 万川 keep only ~5–7 days)
  let earliest = Infinity;
  for (const p of picks) for (const x of p[1]) if (x[0] < earliest) earliest = x[0];
  const partial = w !== '24h' && earliest !== Infinity && (e - earliest) < 0.9 * h * 3600 ? 4 : 0;
  for (const [k, pairs, g, base] of picks) {
    const low = pairs.length && pairs.length < LOW_BUCKETS ? 2 : 0;
    out.push(frag(k, entry(g.success_rate, g.avg_ttft_ms, g.avg_tps, base | low | partial, e, pairs.length ? cells(pairs, e, n, s) : null)));
  }
  return out;
}

// summary endpoint (model-wide only; used for 万川 ChuanAPI, whose per-model endpoint needs login)
export function parseSummary(d, v, skus, w, nowSec) {
  const { h, n, s } = WIN[w];
  const e = gridEnd(w, nowSec);
  const out = [];
  const want = new Set(skus);
  // 2026-12-16: also keep variant SKUs of wanted canonical models ([CC量1]claude-opus-5-5,
  // claude-opus-5-5-thinking …) — canonagg.js folds them into the vendor|@canon|* fallback;
  // dropping them here was why covered vendors still showed 「—」 on variant rows.
  const wantCanon = new Set([...want].map(s => canonOf(s).key));
  let earliest = Infinity;
  for (const m of d.models || []) for (const x of m.recent_success_series || []) if (x.success_rate != null && x.ts < earliest) earliest = x.ts;
  const partial = w !== '24h' && earliest !== Infinity && (e - earliest) < 0.9 * h * 3600 ? 4 : 0;
  for (const m of d.models || []) {
    if (!want.has(m.model_name) && !wantCanon.has(canonOf(m.model_name).key)) continue;
    if (m.success_rate == null && !m.avg_ttft_ms) continue;
    const pairs = (m.recent_success_series || []).filter(x => x.success_rate != null).map(x => [x.ts, x.success_rate]);
    const low = pairs.length && pairs.length < 3 ? 2 : 0;
    out.push(frag(`${v}|${m.model_name}|*`, entry(m.success_rate, m.avg_ttft_ms, m.avg_tps, 1 | low | partial, e, pairs.length ? cells(pairs, e, n, s) : null)));
  }
  return out;
}

export async function fetchText(url, headers = {}, html = false, ms = FETCH_MS) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9', ...headers }, signal: AbortSignal.timeout(ms) });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${t.slice(0, 80).replace(/\s+/g, ' ')}`);
  if (!html && /^\s*</.test(t)) throw new Error('HTML instead of JSON');
  return t;
}

// POST /internal/hbatch  body {v, w, jobs: [[sku, [gkeys]]]}  →  head JSON line + '\n' + comma-joined fragments
export async function runBatch(body, nowSec) {
  const t0 = Date.now();
  const { v, w, jobs } = body;
  const base = body.base || NEWAPI[v]; // auto-discovered vendors pass their origin explicitly
  const frags = []; let ok = 0, fail = 0, bytes = 0, err = null;
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(body.ph || PER_HOST, jobs.length) }, async () => {
    while (i < jobs.length) {
      const [sku, gks, grp] = jobs[i++];
      try {
        const t = await fetchText(`${base}${PERF_PATH[v] || '/api/perf-metrics'}?model=${encodeURIComponent(sku)}&hours=${WIN[w].h}${grp ? '&group=' + encodeURIComponent(grp) : ''}`, {}, false, body.ms || FETCH_MS);
        bytes += t.length;
        const { d, store } = parseFast(t);
        for (const f of parsePerf(d, v, sku, w, gks, nowSec, store)) frags.push(f);
        ok++;
      } catch (e) { fail++; if (!err) err = sku + ': ' + String(e && e.message || e).slice(0, 160); }
    }
  }));
  const head = { v, w, ok, fail, bytes, n: frags.length, err, ms: Date.now() - t0, pg: body.pg || undefined };
  return JSON.stringify(head) + '\n' + frags.join(',');
}
