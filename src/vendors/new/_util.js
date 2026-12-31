// Helpers for the v10 new-vendor modules (own file; shared lib/* is read-only for these modules).
import { makeRow, getJSON, getText, UA } from '../../lib/common.js';
import { whitelistFamily } from '../../lib/whitelist.js';
import { newapiTiers, publicGroups, modelGroupRatio, resolvePricing, adjustCacheTiers, groupRatioMap } from '../../lib/newapi.js';

export { makeRow, getJSON, getText };
/** cheap pre-filter: same family rule index.js applies later. whitelistFamily builds ~20 RegExps per call, so first drop
 *  SKUs naming no whitelisted family keyword (whitelistFamily returns null for those anyway) and memoize per SKU. */
const FAM = /claude|gpt|gemini|deepseek|glm|grok|kimi|qwen/i;
const keepMemo = new Map();
export const keep = sku => {
  if (!FAM.test(sku)) return false;
  let v = keepMemo.get(sku);
  if (v === undefined) { try { v = !!whitelistFamily(sku); } catch { v = false; } keepMemo.set(sku, v); }
  return v;
};

/**
 * GET text but stop reading once `endMarker` appears after `startMarker` (then cancel the body): saves the decode CPU of
 * the tail of large HTML pages. Returns everything read so far (whole body if the markers never appear).
 */
export async function getTextUntil(url, startMarker, endMarker) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'zh-CN,zh;q=0.9' } });
  if (!r.ok) { try { await r.body?.cancel(); } catch {} throw new Error(`HTTP ${r.status} ${url}`); }
  if (!r.body || !r.body.getReader) return r.text();
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let acc = '', si = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) { acc += dec.decode(); break; }
    const from = Math.max(0, acc.length - Math.max(startMarker.length, endMarker.length));
    acc += dec.decode(value, { stream: true });
    if (si < 0) si = acc.indexOf(startMarker, from);
    if (si >= 0 && acc.indexOf(endMarker, Math.max(si, from)) >= 0) { try { await reader.cancel(); } catch {} break; }
  }
  return acc;
}

/** meta.js has no entry for new vendors: makeRow would fill 充值比例 with the default; set it explicitly. */
export function row(id, recharge, o) {
  const r = makeRow(id, o);
  r.values[10] = recharge;
  return r;
}

/**
 * New-API runner with explicit label/source/recharge, whitelist pre-filter and an optional billing_expr rewrite hook.
 * opts: id, base, sym, label, source, recharge, rule, factor(status)->number, fixExpr(expr)->expr,
 *       fastTiers(m)->tiers|undefined (optional faster equivalent of newapiTiers; undefined = use the shared evaluator)
 */
export function newapiX(opts) {
  const { id, base, sym, label, source, recharge, rule, factor = () => 1, fixExpr, fastTiers } = opts;
  const url = base + '/api/pricing';
  return {
    id, url,
    async run({ today }) {
      const [api, st] = await Promise.all([getJSON(url), getJSON(base + '/api/status').catch(() => null)]);
      if (!Array.isArray(api.data)) throw new Error('unexpected response shape');
      const sd = (st && st.data) || {};
      if (sd.quota_per_unit && sd.quota_per_unit !== 500000) throw new Error('non-default quota_per_unit ' + sd.quota_per_unit);
      const F = factor(sd);
      const gr = groupRatioMap(api);
      const rows = []; let skipped = 0, filtered = 0; const errors = {};
      const memo = new Map(); // identical billing_expr strings (timed peak/off-peak exprs evaluate 168 slots) are evaluated once
      const tiersOf = m => {
        if (m.billing_mode !== 'tiered_expr' || !m.billing_expr || (m.quota_type || 0) !== 0) return newapiTiers(m, api);
        let r = memo.get(m.billing_expr);
        if (r === undefined) { try { r = (fastTiers && fastTiers(m)) || newapiTiers(m, api); } catch (e) { r = e; } memo.set(m.billing_expr, r); }
        if (r instanceof Error) throw r;
        return r;
      };
      for (const m of api.data) {
        if (!keep(m.model_name)) { filtered++; continue; }
        if (fixExpr && m.billing_expr) m.billing_expr = fixExpr(m.billing_expr);
        let tiers;
        try { tiers = tiersOf(m); } catch (e) { tiers = null; errors[e.message] = (errors[e.message] || 0) + 1; }
        const groups = publicGroups(api, m);
        if (!groups.length) { skipped++; continue; }
        for (const g of groups) {
          let rp = null;
          try { rp = resolvePricing(api, m, g, gr[g], tiers); } catch { rp = null; }
          if (rp === 'skip') continue;
          const groupK = rp ? rp.k : modelGroupRatio(api, m, g, gr[g]);
          const k = rp && rp.final ? 1 : groupK * F;
          let useTiers = (rp && rp.tiers) ? rp.tiers : tiers;
          if (!useTiers) { skipped++; continue; }
          useTiers = adjustCacheTiers(m, g, useTiers, groupK);
          for (const t of useTiers) {
            const f = v => (v == null ? null : t.final ? v : v * k);
            rows.push(row(id, recharge, {
              sku: m.model_name, group: g, cond: `${g} 分组；${t.label}`, sym, vals: [f(t.in), f(t.out), f(t.cr)], today,
              note: `${rule}（${g} ${gr[g]}x${F !== 1 ? `，币种系数 ${F}` : ''}）`, label, source,
            }));
          }
        }
      }
      return { rows, skipped, info: { filtered_non_whitelist: filtered, skip_reasons: errors, currency_factor: F } };
    },
  };
}

export function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ');
}
export const stripTags = s => decodeEntities(String(s).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** first number in a "$1.23" / "¥0.5" cell; null for "-", "—", empty */
export function money(cell) {
  const m = /[$¥]\s*([0-9][0-9,]*(?:\.[0-9]+)?)/.exec(cell);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}
