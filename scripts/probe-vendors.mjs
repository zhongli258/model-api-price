#!/usr/bin/env node
// Fingerprint probe for relay-station candidates (New-API / Sub2API).
// Usage: node scripts/probe-vendors.mjs <domains.txt|domains.json> [out.json] [--concurrency N]
// Input: one domain per line, or JSON array of strings / {domain,name,source}.
// Output: JSON array, one record per domain: verdict qualified|rejected|unconfirmed|pending + reason.
//
// Fingerprints:
//  New-API: GET /api/status -> data{system_name,quota_display_type,quota_per_unit,register_enabled,
//           price,usd_exchange_rate,custom_currency_*,checkin_enabled,...}
//           GET /api/pricing -> {data:[{model_name,model_ratio,completion_ratio,enable_groups,quota_type}],
//           group_ratio:{group:ratio}, usable_group}
//  Sub2API: GET /api/v1/model-plaza -> {code:0,data:{groups:[{name,rate_multiplier,
//           models:[{name,pricing:{input_price_per_million,...}}]}]}}
// Screening (project rules): default-Chinese homepage (browser-language-following counts),
// public registration, sells quota (pure check-in excluded), currency caliber ($/¥ only;
// custom symbol -> pending), quota_per_unit must be 500000, whitelist model coverage
// (src/lib/whitelist.js), group mapping completeness, market-type oversized groups -> pending,
// minor-sexual-content groups flagged (whole-word; moonshotai "shota" is a false positive),
// mirror dedupe by fingerprint hash (model set + group multipliers).
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { whitelistFamily } from '../src/lib/whitelist.js';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const concArg = process.argv.find(a => a.startsWith('--concurrency='));
const CONC = concArg ? +concArg.split('=')[1] : 12;
const TIMEOUT = 15000;
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36', 'Accept-Language': 'zh-CN,zh;q=0.9' };

async function fetchT(url, json = true) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return json ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const MEDIA = /生图|seedance|seedream|midjourney|banana|绘画|视频(?!验货)|nsfw/i;
const MINOR = /(^|[^a-z])(shota|lolicon|child|minor|underage|萝莉|幼女|未成年|儿童色情)([^a-z]|$)/i;
const minorHit = s => MINOR.test(String(s).replace(/moonshotai/gi, ''));

async function homepageLang(domain) {
  try {
    const html = await fetchT(`https://${domain}/`, false);
    const cjk = (html.match(/[一-鿿]/g) || []).length;
    const lang = (html.match(/<html[^>]*lang=["']?([\w-]+)/i) || [])[1] || '';
    if (cjk >= 20 || /^zh/i.test(lang)) return 'zh';
    // stock New-API/Sub2API SPA shell follows browser language -> counts as Chinese-default,
    // unless it carries a custom English homepage (lots of English text, no CJK).
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
    const words = (text.match(/[A-Za-z]{3,}/g) || []).length;
    if (words > 120 && cjk === 0) return 'en';
    return 'browser';
  } catch { return 'unknown'; }
}

async function probeNewApi(domain) {
  const [st, pr] = await Promise.all([
    fetchT(`https://${domain}/api/status`).catch(() => null),
    fetchT(`https://${domain}/api/pricing`),
  ]);
  const sd = (st && st.data) || {};
  if (!pr || !Array.isArray(pr.data) || !pr.group_ratio) return null;
  const gr = pr.group_ratio;
  const models = pr.data;
  const wl = models.filter(m => whitelistFamily(m.model_name));
  let rows = 0, mapped = 0;
  const groups = new Set(), minorGroups = [];
  for (const g of Object.keys(gr)) { groups.add(g); if (minorHit(g)) minorGroups.push(g); }
  for (const m of wl) {
    const gs = (m.enable_groups || []).filter(g => g in gr && !MEDIA.test(g));
    if (gs.length) mapped++;
    rows += gs.length;
    if (minorHit(m.model_name)) minorGroups.push('model:' + m.model_name);
  }
  const fp = hash(models.map(m => m.model_name).sort().join(',') + '|' +
    Object.entries(gr).sort().map(([g, r]) => g + ':' + r).join(','));
  const disp = sd.quota_display_type || 'USD';
  const symbol = disp === 'CNY' ? '¥' : disp === 'CUSTOM' ? (sd.custom_currency_symbol || '?') : '$';
  return {
    platform: 'New-API', name: sd.system_name || domain, displayType: disp, symbol,
    price: sd.price ?? null,
    exchangeRate: disp === 'CNY' ? (sd.usd_exchange_rate ?? 1)
      : disp === 'CUSTOM' ? (sd.custom_currency_exchange_rate ?? 1) : (sd.usd_exchange_rate ?? null),
    register: sd.register_enabled ?? sd.password_register_enabled ?? null,
    checkin: !!sd.checkin_enabled, quotaPerUnit: sd.quota_per_unit ?? null,
    whitelistModels: wl.length, estRows: rows, mappedModels: mapped,
    groups: groups.size, minorGroups: [...new Set(minorGroups)], fingerprint: fp,
    sellQuota: (sd.price > 0) || !!sd.stripe_unit_price || null,
  };
}

async function probeSub2(domain) {
  const pl = await fetchT(`https://${domain}/api/v1/model-plaza`);
  const groups = pl && pl.data && pl.data.groups;
  if (!Array.isArray(groups)) return null;
  let rows = 0; const wlNames = new Set(), minorGroups = [], fpParts = [];
  for (const g of groups) {
    if (minorHit(g.name)) minorGroups.push(g.name);
    fpParts.push(g.name + ':' + g.rate_multiplier);
    for (const m of g.models || []) {
      fpParts.push(m.name);
      if (whitelistFamily(m.name) && !MEDIA.test(g.name)) { wlNames.add(m.name); rows++; }
      if (minorHit(m.name)) minorGroups.push('model:' + m.name);
    }
  }
  // registration / payment hints from public settings when available
  let register = null, sellQuota = null;
  try {
    const s = await fetchT(`https://${domain}/api/v1/settings/public`);
    const d = (s && s.data) || {};
    register = d.registration_enabled ?? d.register_enabled ?? null;
    sellQuota = d.payment_enabled ?? (d.recharge_url ? true : null);
  } catch { /* optional */ }
  return {
    platform: 'Sub2API', name: domain, displayType: 'USD', symbol: '$',
    price: null, exchangeRate: null, register, checkin: false, quotaPerUnit: null,
    whitelistModels: wlNames.size, estRows: rows, mappedModels: wlNames.size,
    groups: groups.length, minorGroups: [...new Set(minorGroups)],
    fingerprint: hash(fpParts.sort().join(',')), sellQuota,
  };
}

async function probeOne(entry) {
  const domain = (typeof entry === 'string' ? entry : entry.domain).replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
  const base = { domain, name: (entry && entry.name) || domain, source: (entry && entry.source) || 'probe' };
  let r = null, err = '';
  try { r = await probeNewApi(domain); } catch (e) { err = String(e.message || e); }
  if (!r) { try { r = await probeSub2(domain); } catch (e) { err = err || String(e.message || e); } }
  if (!r) return { ...base, platform: null, verdict: 'rejected', reason: 'no public pricing interface / unreachable: ' + err.slice(0, 80) };
  const lang = await homepageLang(domain);
  const rec = { ...base, ...r, name: r.name || base.name };
  const reasons = [];
  let verdict = 'qualified';
  if (r.quotaPerUnit && r.quotaPerUnit !== 500000) { verdict = 'rejected'; reasons.push('quota_per_unit=' + r.quotaPerUnit); }
  if (!r.whitelistModels || !r.estRows) { verdict = 'rejected'; reasons.push('no whitelist models / no group mapping'); }
  if (lang === 'en') { verdict = 'rejected'; reasons.push('english homepage'); }
  if (r.register === false) { verdict = 'rejected'; reasons.push('registration closed'); }
  if (verdict === 'qualified') {
    if (r.groups > 300) { verdict = 'pending'; reasons.push(`pending-market: ${r.groups} groups`); }
    else if (!['$', '¥', '￥'].includes(r.symbol)) { verdict = 'pending'; reasons.push('pending-custom-currency: ' + r.symbol); }
    else if (r.register === null) { verdict = 'unconfirmed'; reasons.push('register flag absent'); }
    else if (lang === 'unknown') { verdict = 'unconfirmed'; reasons.push('homepage language unconfirmed'); }
    else if (r.mappedModels < r.whitelistModels * 0.5) { verdict = 'unconfirmed'; reasons.push(`group mapping partial (${r.mappedModels}/${r.whitelistModels})`); }
    else if (r.sellQuota === false && !r.checkin) { verdict = 'unconfirmed'; reasons.push('top-up entry unconfirmed'); }
    else reasons.push(lang === 'browser' ? 'zh (stock UI follows browser)' : 'zh');
  }
  if (r.minorGroups.length) reasons.push('minor groups to exclude: ' + r.minorGroups.join(','));
  return { ...rec, verdict, reason: reasons.join('; ') };
}

const input = readFileSync(args[0], 'utf8').trim();
const entries = input.startsWith('[') ? JSON.parse(input)
  : input.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
const out = new Array(entries.length);
let i = 0;
await Promise.all(Array.from({ length: Math.min(CONC, entries.length) }, async () => {
  while (i < entries.length) { const idx = i++; out[idx] = await probeOne(entries[idx]); }
}));
// mirror dedupe: same fingerprint -> keep first qualified, mark rest pending
const seen = new Map();
for (const r of out) {
  if (r.verdict !== 'qualified' || !r.fingerprint) continue;
  if (seen.has(r.fingerprint)) { r.verdict = 'pending'; r.reason = 'mirror fingerprint same as ' + seen.get(r.fingerprint) + '; ' + r.reason; }
  else seen.set(r.fingerprint, r.domain);
}
const dest = args[1] || 'probe-out.json';
writeFileSync(dest, JSON.stringify(out, null, 1));
const counts = {};
for (const r of out) counts[r.verdict] = (counts[r.verdict] || 0) + 1;
console.log(`probed ${out.length}:`, counts, '->', dest);
