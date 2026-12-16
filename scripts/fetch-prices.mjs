// Daily price fetch: run every auto vendor module (shared verbatim with the CF version),
// apply whitelist (incl. negative-price block, zero prices kept), keep previous rows on
// failure, then rebuild dist/. Polite by default: bounded concurrency, per-vendor timeout,
// small random start jitter. Env: ONLY=id,id (sample), CONCURRENCY=12, TIMEOUT_MS=30000.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyWhitelist } from '../src/lib/whitelist.js';
import { AUTO, NAMES, BLOCKED } from './registry.mjs';
import { STATE, buildDist, shanghaiDate, readJSON, writeJSON, loadRows, saveRows } from './build.mjs';
import { pricingFieldFindings, KNOWN_FIELD_COUNT } from '../src/lib/field-audit.js';

const CONCURRENCY = Number(process.env.CONCURRENCY || 12);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 30000);
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map(s => s.trim()).filter(Boolean)) : null;
const started = new Date();
const today = shanghaiDate(started);
const prevStatus = readJSON(join(STATE, 'status-vendors.json'), {});
mkdirSync(join(STATE, 'rows'), { recursive: true });

const targets = AUTO.filter(v => !BLOCKED[v.id] && (!only || only.has(v.id)));
const vendorStatus = {};
let done = 0, okCount = 0;
const failed = [];

async function runOne(v) {
  await new Promise(f => setTimeout(f, Math.random() * 800)); // jitter: don't hit 855 sites in one burst
  const t0 = Date.now();
  try {
    const res = await Promise.race([
      v.run({ today }),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${TIMEOUT_MS}ms`)), TIMEOUT_MS)),
    ]);
    if (!res.rows.length) throw new Error('vendor returned 0 priced rows');
    const fetched = res.rows.length;
    const rows = applyWhitelist(res.rows);
    const negSkipped = rows.negSkipped || 0;
    saveRows(v.id, rows);
    vendorStatus[v.id] = { name: NAMES[v.id], mode: 'auto', ok: true,
      last_success: started.toISOString(), last_attempt: started.toISOString(),
      rows: rows.length, fetched_rows: fetched, skipped_models: (res.skipped || 0) + negSkipped,
      ms: Date.now() - t0, error: null,
      info: negSkipped ? { ...(res.info || {}), negative_price_rows: negSkipped } : (res.info || undefined) };
    okCount++;
  } catch (e) {
    const prev = prevStatus[v.id] || {};
    const kept = loadRows(v.id);
    vendorStatus[v.id] = { ...prev, name: NAMES[v.id], mode: 'auto', ok: false,
      last_attempt: started.toISOString(), error: String(e && e.message || e).slice(0, 300),
      rows: kept ? kept.length : 0, stale: !!kept };
    failed.push(v.id);
  }
  if (++done % 100 === 0) console.log(`  ${done}/${targets.length} (ok ${okCount}, failed ${failed.length})`);
}

let i = 0;
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
  while (i < targets.length) await runOne(targets[i++]);
}));
console.log(`fetch done: ${okCount}/${targets.length} ok, ${failed.length} failed${failed.length ? ' (' + failed.slice(0, 20).join(', ') + (failed.length > 20 ? ', …' : '') + ')' : ''}`);

// pricing-field audit: unknown pricing-ish fields in vendor APIs (see src/lib/field-audit.js).
// Written to state/ so buildDist publishes it with gh-pages; never blocks the build.
const hostToVendors = {};
for (const v of AUTO) { try { (hostToVendors[new URL(v.url).hostname] ||= []).push(v.id); } catch {} }
const findings = pricingFieldFindings().map(f => ({ vendors: hostToVendors[f.host] || [], ...f }));
writeJSON(join(STATE, 'pricing-field-audit.json'), {
  generated_at: new Date().toISOString(), known_fields: KNOWN_FIELD_COUNT,
  vendors_checked: targets.length, new_field_hosts: findings.length, findings,
});
if (findings.length) {
  console.log(`⚠️ PRICING FIELD AUDIT: ${findings.length} host(s) with unknown pricing fields — check state/pricing-field-audit.json`);
  for (const f of findings) console.log(`  ⚠️ ${f.vendors.join(',') || f.host} (${f.host}): ${f.fields.map(x => `${x.level}.${x.field}×${x.models}`).join(', ')}`);
} else console.log(`pricing field audit: clean (${KNOWN_FIELD_COUNT} known fields)`);

const { status } = buildDist({ trigger: process.env.TRIGGER || 'manual', started, vendorStatus });
console.log(`built: ${Object.keys(status.vendors).length} vendors, ${status.total_rows} rows, ${status.shards} shards, top ${status.top_rows} rows/${status.top_bytes}B, failed vendors ${status.failed_vendors.length}`);
