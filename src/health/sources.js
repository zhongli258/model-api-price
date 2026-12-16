// v19: availability sources other than New-API per-model perf. Each takes the vendor's plan {sku: [gkeys]} and returns
// { segs: {window: [fragments]}, info }. Windows: '24h' | '7d' | '30d' | '90m' (MoonUp) | '?' (InferAI, window not labelled).
import { WIN, gridEnd, cells, entry, frag, tsOf, LOW_REQ, PROBE } from './conf.js';
import { fetchText, parseSummary } from './newapi.js';
import { loadPX, spiderGroups } from '../vendors/new/spider.js'; // 2026-12-02

const allG = plan => { const s = new Set(); for (const gs of Object.values(plan || {})) for (const g of gs) s.add(g); return s; };
const J = async url => JSON.parse(await fetchText(url));

// TokenFlow365 console /api/channel-status: per group (channel) real-request availability, first-token ms, request count, 144 × 10-min history
async function tokenflow365(plan, now) {
  const d = await J('https://console.tokenflow365.com/api/channel-status');
  const chans = (d.channels || []).filter(c => c.availability != null);
  const e = gridEnd('24h', now), up = tsOf(d.updated_at) || now, bs = d.bucket_seconds || 600;
  const out = [];
  for (const g of allG(plan)) {
    const c = chans.filter(c => g === c.name || g.startsWith(c.name)).sort((a, b) => b.name.length - a.name.length)[0];
    if (!c) continue;
    const hist = c.history || [], n = hist.length;
    const pairs = hist.map((x, i) => [up - (n - i) * bs, x == null ? null : x * 100]);
    out.push(frag(`tokenflow365|*|${g}`, entry(c.availability * 100, c.first_token_ms, null, (c.requests || 0) < LOW_REQ ? 2 : 0, e, cells(pairs, e, 24, 3600))));
  }
  return { segs: { '24h': out }, info: { channels: chans.length, groups: out.length } };
}

// InferAI model-plaza: models[].performance_by_group {groupId: {success_rate, request_count, recent_buckets[3 hourly]}}; window not labelled
async function inferai(plan, now) {
  const d = (await J('https://inferaichat.com/api/v1/model-plaza')).data || {};
  const e = gridEnd('24h', now);
  const out = [];
  for (const g of d.groups || []) {
    for (const m of g.models || []) {
      const gks = plan[m.name]; if (!gks || !gks.includes(g.name)) continue;
      const pb = m.performance_by_group || {}; const ks = Object.keys(pb); if (!ks.length) continue;
      const p = pb[String(g.id)] || (ks.length === 1 ? pb[ks[0]] : ks.map(k => pb[k]).sort((a, b) => (b.request_count || 0) - (a.request_count || 0))[0]);
      if (!p || p.success_rate == null) continue;
      const pairs = (p.recent_buckets || []).map(b => [tsOf(b.bucket_start), b.success_rate, b.request_count]);
      out.push(frag(`inferai|${m.name}|${g.name}`, entry(p.success_rate, null, null, (p.request_count || 0) < LOW_REQ ? 2 : 0, e, cells(pairs, e, 24, 3600))));
    }
  }
  return { segs: { '?': out }, info: { entries: out.length } };
}

// MoonUp marketplace: per group availability over 90 minutes (18 × 5-min buckets, success/total counts, TTFT p50)
async function moonup(plan) {
  const d = (await J('https://moonup.dev/api/v1/marketplace/models')).data || [];
  const want = allG(plan); const out = [];
  for (const it of d) {
    if (!want.has(it.name)) continue;
    const a = it.availability; if (!a || a.availability_rate == null) continue;
    const days = a.days || []; const ts = days.map(x => tsOf(x.date));
    const e = ts.length ? Math.max(...ts) + 300 : null;
    const tt = (a.health && a.health.ttft_p50_ms) || [...days].reverse().map(x => x.health && x.health.ttft_p50_ms).find(Boolean);
    const ser = e ? cells(days.map((x, i) => [ts[i], x.total_count ? x.success_count / x.total_count * 100 : null, x.total_count]), e, days.length, 300) : null;
    out.push(frag(`moonup|*|${it.name}`, entry(a.availability_rate * 100, tt, null, (a.total_count || 0) < LOW_REQ ? 2 : 0, e, ser)));
  }
  return { segs: { '90m': out }, info: { groups: out.length } };
}

// Aimyria channel-status (real traffic): ?range=7d|30d per monitored group; no per-bucket series for these windows
async function aimyria(plan) {
  const want = allG(plan); const segs = {}; let n = 0;
  for (const w of ['7d', '30d']) {
    const d = (await J('https://aimyria.com/api/v1/aimyria/channel-status?range=' + w)).data || {};
    segs[w] = [];
    for (const it of d.items || []) {
      if (!want.has(it.group_name) || it.availability == null) continue;
      segs[w].push(frag(`aimyria|*|${it.group_name}`, entry(it.availability <= 1 ? it.availability * 100 : it.availability, it.avg_ttft_ms, null, (it.samples || 0) < LOW_REQ ? 2 : 0, null, null)));
      n++;
    }
  }
  return { segs, info: { entries: n } };
}

// 万川 ChuanAPI: anonymous /api/perf-metrics/summary (model-wide; per-group endpoint needs login). History kept ~5 days. One window per invocation.
function chuanapi(w) {
  return async (plan, now) => {
    const d = (await J('https://chuanapi.com/api/perf-metrics/summary?hours=' + WIN[w].h)).data || {};
    const f = parseSummary(d, 'chuanapi', Object.keys(plan || {}), w, now);
    return { segs: { [w]: f }, info: { models: f.length } };
  };
}

// v19 Part 2: OpenOx has no own per-model data; its /status page points to the third-party monitor 中转查 (zhongzhuancha.com), which probes
// openox.tech/v1 with real requests for 4 models (claude-opus-5-5, claude-sonnet-5-5, gpt-6-astra, gpt-6.1-sol; monitor group not one of
// OpenOx's pricing groups → model-wide value, dimmed on the page). One window per invocation (each response ~0.3–0.45 MB).
function zzc(w) {
  return async (plan, now) => {
    const d = await J('https://zhongzhuancha.com/api/transit/monitoring?kind=&hours=' + WIN[w].h);
    const e = gridEnd(w, now); const out = [];
    for (const it of d.items || []) {
      if (it.siteSlug !== 'openox' || !plan[it.model] || it.availability == null) continue;
      const pairs = (it.buckets || []).filter(Boolean).map(b => [tsOf(b.from), b.total ? b.passed / b.total * 100 : null, b.total]); // v19c: null buckets seen 2026-11-30
      out.push(frag(`z:openox|${it.model}|*`, entry(it.availability * 100, it.firstToken, it.tps, 1 | ((it.total || 0) < LOW_REQ ? 2 : 0), e, cells(pairs, e, WIN[w].n, WIN[w].s))));
    }
    return { segs: { [w]: out }, info: { models: out.length } };
  };
}

// v19 Part 2: 真测 ztest.ai — third-party real-request monitor, per model × group, 24h with hourly cells (n/total in each cell title).
// Our vendors listed there: OpenOx (openox), Yomi (yomiapi). Third-party keys are prefixed 'z:' so a site's own value always wins on the page.
const ZTEST = [['openox', 'openox'], ['yomiapi', 'yomi']];
const norm = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
async function ztest(plans, now) {
  const e = gridEnd('24h', now); const out = []; const info = {};
  const y = new Date((now + 8 * 3600) * 1000).getUTCFullYear();
  for (const [slug, v] of ZTEST) {
    const plan = plans[v] || {}; const bySku = {}; const gks = new Set();
    for (const [sku, gs] of Object.entries(plan)) { (bySku[norm(sku)] ||= []).push(sku); gs.forEach(g => gks.add(g)); }
    const t = await fetchText('https://ztest.ai/site/' + slug, { Accept: 'text/html' }, true);
    const RE = /<span class="hm-name">([^<]+)<\/span><span class="hm-grp">([^<]+)<\/span><b[^>]*>([^<]*)<\/b><\/div>\s*<div class="hr"><span class="cells"[^>]*>([\s\S]*?)<\/span><\/div>/g;
    let m, n = 0;
    while ((m = RE.exec(t))) {
      const skus = bySku[norm(m[1].replace(/&amp;/g, '&'))]; if (!skus) continue;
      const zg = m[2].replace(/&amp;/g, '&').trim();
      let g = gks.has(zg) ? zg : null;
      if (!g) { const c = [...gks].filter(x => x.includes(zg)); if (c.length === 1) g = c[0]; }
      if (!g) continue;
      const sr = parseFloat(m[3]); if (!Number.isFinite(sr)) continue;
      const pairs = []; let tot = 0;
      for (const c of m[4].matchAll(/title="[^"]*?(\d{2})-(\d{2}) (\d{2}):00–[^"]*?可用率 ([0-9.]+)%（(\d+)\/(\d+) 次成功）/g)) {
        const ts = Date.UTC(y, Number(c[1]) - 1, Number(c[2]), Number(c[3])) / 1000 - 8 * 3600;
        pairs.push([ts > now + 86400 ? ts - 365 * 86400 : ts, Number(c[4]), Number(c[6])]); tot += Number(c[6]);
      }
      for (const sku of skus) if (plan[sku].includes(g)) { out.push(frag(`z:${v}|${sku}|${g}`, entry(sr, null, null, tot && tot < LOW_REQ ? 2 : 0, e, cells(pairs, e, 24, 3600)))); n++; }
    }
    info[v] = n;
  }
  return { segs: { '24h': out }, info };
}


// v19c: Crab AI — public (no login; settings channel_status_require_auth:false) /api/v1/channel-groups/status: per channel group, ACTIVE
// PROBE availability (ttft_source "probe") with timelines day (30 × 1 d), hour (25 × 1 h), minute (31 × 5 min) and availability_by_grain
// {day = 30d, hour = 24h}. Price rows' group key is 「组 <name>」. One request (~75 KB). 7d = last 7 day points.
async function crab(plan, now) { return channelGroupsStatus('crab', 'https://crab-ai.net', plan, now); }

// Generic Sub2API /api/v1/channel-groups/status (same shape as Crab; auto-discovered vendors whose
// site enables public channel status). Group key = price rows' gkey, optionally 「组 」-prefixed.
export async function channelGroupsStatus(v, origin, plan, now) {
  const d = (await J(origin + '/api/v1/channel-groups/status')).data || {};
  const want = {}; for (const g of allG(plan)) want[g.replace(/^组\s*/, '')] = g;
  const segs = { '24h': [], '7d': [], '30d': [] }; let n = 0;
  const avg = a => { const x = a.filter(v => v != null && Number.isFinite(v)); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; };
  for (const it of d.items || []) {
    const g = want[it.name]; if (!g) continue;
    const tl = it.timelines || {}, bg = it.availability_by_grain || {};
    const hour = (tl.hour || []).map(x => [tsOf(x.at), x.availability, x.ttft_ms]);
    const day = (tl.day || []).map(x => [tsOf(x.at), x.availability, x.ttft_ms]);
    const k = `${v}|*|${g}`;
    const e24 = gridEnd('24h', now), e7 = gridEnd('7d', now), e30 = gridEnd('30d', now);
    // 24h: hourly points, availability_by_grain.hour
    if (bg.hour != null) segs['24h'].push(frag(k, entry(bg.hour, avg(hour.map(x => x[2])), null, PROBE, e24, cells(hour.map(x => [x[0], x[1]]), e24, 24, 3600))));
    // 30d / 7d: daily points (a day cell is spread over the four 6-hour cells of the 7d grid)
    const dd = day.filter(x => x[1] != null);
    const part30 = dd.length && (now - Math.min(...dd.map(x => x[0]))) < 0.9 * 30 * 86400 ? 4 : 0;
    const sr30 = it.availability_30d ?? bg.day;
    if (sr30 != null) segs['30d'].push(frag(k, entry(sr30, avg(day.map(x => x[2])), null, PROBE | part30, e30, cells(day.map(x => [x[0], x[1]]), e30, 30, 86400))));
    const last7 = day.filter(x => x[0] != null && x[0] >= now - 7 * 86400 - 3600);
    const sr7 = avg(last7.map(x => x[1]));
    const part7 = last7.filter(x => x[1] != null).length < 6 ? 4 : 0;
    if (sr7 != null) segs['7d'].push(frag(k, entry(sr7, avg(last7.map(x => x[2])), null, PROBE | part7, e7, cells(last7.flatMap(x => [0, 1, 2, 3].map(q => [x[0] + q * 21600, x[1]])), e7, 28, 21600))));
    n++;
  }
  return { segs, info: { groups: n, items: (d.items || []).length, probe: true } };
}

// v19c: UniAPI — public Uptime-Kuma status page status.uniapi.ai (/api/config names + /api/heartbeat: 100 beats every 10 min ≈ 16.5 h,
// uptimeList "<id>_24" = 24 h uptime 0..1). ACTIVE PROBES, 24h only. Monitors 「【稳|默|逆】<OpenAI|Anthropic> <ver> <family>」 → price
// groups 稳定 / Default / Bridge (逆向) and SKUs claude-<family>-<a>-<b>[-yyyymmdd] / gpt-<ver>[-yyyy-mm-dd]. Monitors without a beat in
// the last 24 h (the paused "Other Models") are skipped. 首字 slot = mean probe response time (ping) over 24 h.
const UNI_G = { '稳': '稳定', '默': 'Default', '逆': 'Bridge' };
export function uniapiMatch(name, plan) {
  const m = /^【(稳|默|逆)】\s*(OpenAI|Anthropic)\s+(.+)$/.exec(String(name).trim()); if (!m) return [];
  const gw = UNI_G[m[1]]; const rest = m[3].toLowerCase();
  let re;
  if (m[2] === 'Anthropic') {
    const v = /(\d+)\.(\d+)/.exec(rest), f = /(opus|sonnet|haiku)/.exec(rest); if (!v || !f) return [];
    re = new RegExp(`^claude-${f[1]}-${v[1]}-${v[2]}(-\\d{8})?$`);
  } else {
    const v = /^(\d+(?:\.\d+)?)$/.exec(rest.trim()); if (!v) return []; // only plain "5.5"-style names (no mini/nano/chat/系列)
    re = new RegExp(`^gpt-${v[1].replace('.', '\\.')}(-\\d{4}-\\d{2}-\\d{2})?$`);
  }
  const out = [];
  for (const [sku, gs] of Object.entries(plan || {})) if (re.test(sku)) for (const g of gs) { const t = /渠道分组\s*(\S+?)（/.exec(g); if (t && t[1] === gw) out.push([sku, g]); }
  return out;
}
async function uniapi(plan, now) {
  // CPU: the heartbeat response is ~420 KB; only the matched monitors' beat arrays are cut out (indexOf) and read by regex — no JSON.parse
  const [c, ht] = await Promise.all([J('https://status.uniapi.ai/api/config'), fetchText('https://status.uniapi.ai/api/heartbeat')]);
  const e = gridEnd('24h', now); const out = []; let mon = 0, stale = 0;
  const hb0 = ht.indexOf('"heartbeatList"'), up0 = ht.indexOf('"uptimeList"');
  if (hb0 < 0) throw new Error('no heartbeatList in /api/heartbeat');
  const RB = /"status":(\d+)[^{}]*?"time":"([^"]+)"[^{}]*?"ping":(null|[0-9.]+)/g;
  // one pass over the monitor keys of heartbeatList (repeated indexOf over the whole text was ~5 ms in node)
  const pos = {}; const RK = /"(\d+)":\[/g; RK.lastIndex = hb0; let q;
  while ((q = RK.exec(ht)) && (up0 < hb0 || q.index < up0)) { pos[q[1]] = RK.lastIndex; const z = ht.indexOf(']', RK.lastIndex); if (z < 0) break; RK.lastIndex = z; }
  for (const grp of c.publicGroupList || []) for (const m of grp.monitorList || []) {
    const hits = uniapiMatch(m.name, plan); if (!hits.length) continue;
    mon++;
    const k0 = pos[m.id]; const k1 = k0 != null ? ht.indexOf(']', k0) : -1;
    const seg = k0 != null && k1 > k0 ? ht.slice(k0, k1) : '';
    const recent = []; let x; RB.lastIndex = 0;
    while ((x = RB.exec(seg))) { const t = Math.floor(Date.parse(x[2].replace(' ', 'T') + 'Z') / 1000); if (t > now - 86400) recent.push([t, Number(x[1]), x[3] === 'null' ? null : Number(x[3])]); }
    if (!recent.length) { stale++; continue; }
    const um = up0 >= 0 ? new RegExp('"' + m.id + '_24":([0-9.eE-]+)').exec(ht.slice(up0)) : null;
    const sr = um ? Number(um[1]) * 100 : recent.filter(b => b[1] === 1).length / recent.length * 100;
    const pings = recent.filter(b => b[1] === 1 && b[2] > 0).map(b => b[2]);
    const ping = pings.length ? pings.reduce((s, v) => s + v, 0) / pings.length : null;
    const ser = cells(recent.map(b => [b[0], b[1] === 1 ? 100 : b[1] === 0 ? 0 : null]), e, 24, 3600);
    for (const [sku, g] of hits) out.push(frag(`uniapi|${sku}|${g}`, entry(sr, ping, null, PROBE, e, ser)));
  }
  return { segs: { '24h': out }, info: { monitors: mon, stale, entries: out.length, probe: true } };
}

// 2026-12-02: 凌云API (user-submitted) — public market JSON /api/v1/market/products?limit=100: per product (= price group
// 「店铺 · 商品名」) health.hourly[24] {hour ISO, requests, success_rate 0..1} = real traffic over the last 24 h (the product dialog's
// 「近期」 chart). Per-model success/首字 are hidden by the site (visible_metrics false) → group-wide 24h only, no 首字/吞吐.
async function lingyun(plan, now) {
  const want = allG(plan); const e = gridEnd('24h', now); const out = []; let items = [], cur = null;
  for (let i = 0; i < 5; i++) {
    const d = await J('https://api.lingyunapi.xyz/api/v1/market/products?limit=100' + (cur ? '&cursor=' + encodeURIComponent(cur) : ''));
    items = items.concat(d.items || []); cur = d.next_cursor; if (!cur) break;
  }
  for (const it of items) {
    const g = `${it.store_name} · ${it.product_name}`; if (!want.has(g)) continue;
    const hr = ((it.health || {}).hourly || []).map(x => [tsOf(x.hour), x.success_rate == null ? null : x.success_rate * 100, x.requests || 0]);
    let n = 0, ok = 0; for (const [, v, w] of hr) if (v != null && w) { n += w; ok += v * w; }
    if (!n) continue;
    out.push(frag(`lingyun|*|${g}`, entry(ok / n, null, null, n < LOW_REQ ? 2 : 0, e, cells(hr, e, 24, 3600))));
  }
  return { segs: { '24h': out }, info: { products: items.length, entries: out.length } };
}

// 2026-12-02: spiderai (user-submitted) — public /api/v1/spiderai/status (the 分组状态 page): per status group 48 × 30-min buckets
// {s, ttft_ms, ok, n} over the last 24 h (real requests; an idle group gets one minimal probe call per 5 min), uptime24 = the page's
// 「24 小时可用」, ttft_ms = 首字. Status group id = PX_DATA.usd.ourGroupId[pricing group id]; names from the pricing data (app.js).
async function spider(plan, now) {
  const want = allG(plan); const e = gridEnd('24h', now); const out = [];
  const [D, st] = await Promise.all([loadPX(), J('https://spiderai.fun/api/v1/spiderai/status')]);
  const byStatus = new Map((st.groups || []).map(g => [g.id, g]));
  const up = tsOf(st.updated) || now, bs = st.bucket_seconds || 1800;
  for (const g of spiderGroups(D)) {
    if (!want.has(g.name)) continue;
    const s = byStatus.get(g.statusId); if (!s || s.uptime24 == null) continue;
    const b = s.buckets || [], n = b.length; let req = 0;
    const pairs = b.map((x, i) => { req += x.n || 0; return [up - (n - i) * bs, x.n ? x.ok / x.n * 100 : null, x.n || 0]; });
    out.push(frag(`spider|*|${g.name}`, entry(s.uptime24 * 100, s.ttft_ms, null, req < LOW_REQ ? 2 : 0, e, cells(pairs, e, 24, 3600))));
  }
  return { segs: { '24h': out }, info: { groups: (st.groups || []).length, entries: out.length } };
}

export const SOURCES = { crab, uniapi, tokenflow365, inferai, moonup, aimyria, chuanapi24: chuanapi('24h'), chuanapi7d: chuanapi('7d'), chuanapi30d: chuanapi('30d'), openox24: zzc('24h'), openox7d: zzc('7d'), openox30d: zzc('30d'), ztest, lingyun, spider };

export async function runSource(name, plan, now) {
  const t0 = Date.now();
  try {
    const { segs, info } = await SOURCES[name](plan || {}, now);
    let n = 0; const parts = [];
    for (const [w, f] of Object.entries(segs)) { n += f.length; if (f.length) parts.push(w + '\u0003' + f.join(',')); }
    return JSON.stringify({ src: name, ok: true, n, info, ms: Date.now() - t0 }) + '\n' + parts.join('\u0002');
  } catch (e) {
    return JSON.stringify({ src: name, ok: false, n: 0, err: String(e && e.message || e).slice(0, 200), ms: Date.now() - t0 }) + '\n';
  }
}
