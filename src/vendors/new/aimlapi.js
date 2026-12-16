// AI/ML API (aimlapi.com): the pricing page https://aimlapi.com/ai-ml-api-pricing is a static server-rendered table (~1.1 MB).
// Language-model rows are <tr data-c="l" data-id="<provider/model>" [data-dep="1"]>; cells: provider, model (<a href="/models/<slug>">),
// modalities, capabilities, context, input "$X<small>cache $Y</small>", output "$Z" ('—' = none) — $ / 1M tokens. No groups.
// SKU = data-id, or the /models/<slug> when a row has none. Duplicate rows (same SKU + prices, two marketing slugs) are collapsed.
// Parsing scans the raw bytes (no full-page decode, no regex over the page); only whitelisted rows are decoded and parsed.
import { UA, row, keep, NOGROUP } from './_v10c.js';

const ID = 'aimlapi', URL = 'https://aimlapi.com/ai-ml-api-pricing';
const LABEL = '[AI/ML API](https://aimlapi.com/)';
const SOURCE = '[价格页](https://aimlapi.com/ai-ml-api-pricing)';
const RECHARGE = '未找到公开比例';
const NOTE = '页面显示 $ / 1M tokens（价格页静态表格 Language Models 段，Input 列内 cache 为缓存读取价）';

function money(s, from = 0) {
  const i = s.indexOf('$', from);
  if (i < 0) return null;
  let j = i + 1; while (j < s.length && ((s.charCodeAt(j) >= 48 && s.charCodeAt(j) <= 57) || s[j] === '.' || s[j] === ',')) j++;
  const n = Number(s.slice(i + 1, j).replace(/,/g, ''));
  return j > i + 1 && Number.isFinite(n) ? n : null;
}
/** cells [start,end) of the n-th..m-th <td> inside one row */
function cells(tr, want) {
  const out = []; let p = 0, n = 0;
  while (n <= want) {
    const a = tr.indexOf('<td', p); if (a < 0) break;
    const b = tr.indexOf('>', a); const e = tr.indexOf('</td>', b);
    if (e < 0) break;
    out.push(tr.slice(b + 1, e)); p = e + 5; n++;
  }
  return out;
}

const enc = s => Uint8Array.from(s, c => c.charCodeAt(0));
const B_TR = enc('<tr'), B_HDR_L = enc('<tr class="pt-h" data-c="l"'), B_ROW = enc('<tr data-c="l"'), B_END = enc('</tr>'), B_ID = enc('data-id="'), B_DEP = enc('data-dep'), B_HREF = enc('href="/models/');
/** byte-pattern search using the native Uint8Array.indexOf for the first byte */
const at = (u8, pat, i) => { for (let k = 0; k < pat.length; k++) if (u8[i + k] !== pat[k]) return false; return true; };
function find(u8, pat, from, to = u8.length) {
  const f = pat[0], n = pat.length;
  for (let i = u8.indexOf(f, from); i >= 0 && i + n <= to; i = u8.indexOf(f, i + 1)) {
    let k = 1; while (k < n && u8[i + k] === pat[k]) k++;
    if (k === n) return i;
  }
  return -1;
}
const dec = new TextDecoder();

/**
 * Parses the page bytes without decoding the whole 1.1 MB (a full UTF-8 decode alone costs ~4 ms CPU): rows are located by byte
 * search; only the data-id (or /models/<slug>) of each row is decoded, and the row's HTML only when the SKU passes the whitelist.
 */
export function parseAiml(u8) {
  const res = []; let p = 0, seen = 0, filtered = 0, first = true;
  for (;;) {
    let a;
    if (first) { a = find(u8, B_ROW, 0); first = false; }
    else { // rows are contiguous: stop at the first <tr> that is neither a language row nor the language header (next category)
      a = find(u8, B_TR, p);
      while (a >= 0 && at(u8, B_HDR_L, a)) a = find(u8, B_TR, a + 3);
      if (a >= 0 && !at(u8, B_ROW, a)) break;
    }
    if (a < 0) break;
    const gt = u8.indexOf(0x3e, a); const end = find(u8, B_END, gt);
    if (gt < 0 || end < 0) break;
    p = end + 5; seen++;
    let sku = null;
    const ia = find(u8, B_ID, a, gt);
    if (ia >= 0) { const s0 = ia + B_ID.length; sku = dec.decode(u8.subarray(s0, u8.indexOf(0x22, s0))); }
    else { const ih = find(u8, B_HREF, gt, end); if (ih >= 0) { const s0 = ih + B_HREF.length; sku = dec.decode(u8.subarray(s0, u8.indexOf(0x22, s0))); } }
    if (!sku || !keep(sku)) { filtered++; continue; }
    const dep = find(u8, B_DEP, a, gt) >= 0;
    const tr = dec.decode(u8.subarray(gt + 1, end));
    const c = cells(tr, 6);
    if (c.length < 7) continue;
    const inCell = c[5], outCell = c[6];
    const ci = inCell.indexOf('<small');
    const vin = money(ci < 0 ? inCell : inCell.slice(0, ci));
    const vcr = ci < 0 ? null : money(inCell, ci);
    const vout = money(outCell);
    const name = c[1].replace(/<[^>]*>/g, '').trim();
    res.push({ sku, name, dep, in: vin, out: vout, cr: vcr });
  }
  return { res, seen, filtered };
}

async function fetchBytes(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}

export default {
  id: ID, url: URL,
  async run({ today }) {
    const html = await fetchBytes(URL);
    const { res, seen, filtered } = parseAiml(html);
    if (!seen) throw new Error('no <tr data-c="l"> rows (page layout changed?)');
    const rows = []; const dup = new Set(); let skipped = 0, dups = 0;
    for (const r of res) {
      if (r.in == null && r.out == null) { skipped++; continue; }
      const key = `${r.sku}|${r.in}|${r.out}|${r.cr}`;
      if (dup.has(key)) { dups++; continue; }
      dup.add(key);
      rows.push(row(ID, RECHARGE, {
        sku: r.sku, group: NOGROUP, cond: `标准档${r.dep ? '；页面标注已弃用（data-dep）' : ''}`, sym: '$', vals: [r.in, r.out, r.cr], today,
        note: NOTE + (r.name ? `；页面名称 ${r.name}` : ''), label: LABEL, source: SOURCE,
      }));
    }
    return { rows, skipped, info: { table_rows: seen, filtered_out_by_whitelist: filtered, duplicates_collapsed: dups, page_bytes: html.length } };
  },
};
