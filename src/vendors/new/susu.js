// v18 (2026-11-29) 苏苏 AI 中转 (susu.wiki): heavily customised New-API. GET /api/pricing (public, no login) returns one entry per
// (model, group) card — the same model_name appears in many entries, each with its own `group_ratio` override and billing_expr.
// The 模型广场 page (标准 = 充值, identical numbers) shows per card: tier price × 本卡分组倍率, written with a "$" symbol;
// the site states 「站内美元人民币 1:1，100万额度=¥1」 and card texts give the same numbers in ¥ → recorded as ¥ (user rule: prefer CNY
// when the page offers it; numbers unchanged, no FX conversion).
// quota_per_unit = 1,000,000 (not New-API's 500,000): ratio-priced entries show model_ratio × 1e6/qpu (= ×1 here, not ×2) —
// checked on the page: buzz08 deepseek-v4.1-flash-1017 (ratio 1, ×0.08) $0.08/$0.32; tavern008 claude-opus-5-5 (ratio 4, ×0.08) $0.32/$1.6.
// billing_expr coefficients are $/1M quota as usual (glm-5.4 p*8 × 0.01 = $0.08 on the page).
// Skipped: per-call (quota_type 1, billing_mode "price"), groups whose public label advertises sexual content involving minors.
import { getJSON, makeRow } from '../../lib/common.js';
import { exprTiers, parse, evaluate } from '../../lib/expr.js';
import { keep } from './_util.js';

const ID = 'susu';
const BASE = 'https://susu.wiki';
const LABEL = '[苏苏 AI 中转](https://susu.wiki/)';
const SOURCE = '[模型广场](https://susu.wiki/pricing) · [公开 API](https://susu.wiki/api/pricing)';
const RECHARGE = '1:1（站内说明「站内美元人民币 1:1，100万额度=¥1」，见模型广场卡片说明）';
const EXCLUDE_GROUP = /幼女|未成年|萝莉|儿童/;

// CPU (Free plan, 10 ms): ~90 distinct exprs per run. The two common shapes are read with a regex instead of the shared evaluator,
// and `(tier("x", BODY)) * (time cond ? M : 1) * …` (峰谷) evaluates only the time factor over 7×24 slots once. Output is identical
// to exprTiers (labels and values; checked over the whole susu cache by test_v18_new.mjs --check); anything else → exprTiers.
const NUM = '(\\d+(?:\\.\\d+)?)';
const BODY = /^\s*(?:(?:p|c|cr|cc|cc1h|cc5m|cc12h)\s*\*\s*\d+(?:\.\d+)?\s*\+?\s*)+$/;
function coefs(body) {
  if (!BODY.test(body)) return null;
  const o = { p: 0, c: 0, cr: 0 };
  for (const m of body.matchAll(new RegExp('\\b(p|c|cr|cc|cc1h|cc5m|cc12h)\\s*\\*\\s*' + NUM, 'g'))) if (m[1] in o) o[m[1]] += Number(m[2]);
  return o;
}
const ONE = /^\s*tier\("([^"]+)",\s*([^()]*)\)\s*$/s;
const LEN2 = /^\s*len\s*<=\s*(\d+)\s*\?\s*tier\("([^"]+)",\s*([^()]*)\)\s*:\s*tier\("([^"]+)",\s*([^()]*)\)\s*$/s;
const TIMED = /^\s*\(tier\("([^"]+)",\s*([^()]*)\)\)\s*\*\s*(.+)$/s;
const pad = n => String(n).padStart(2, '0');
function hourRanges(hs) {
  hs = [...hs].sort((a, b) => a - b); const out = [];
  for (let i = 0; i < hs.length;) { let j = i; while (j + 1 < hs.length && hs[j + 1] === hs[j] + 1) j++; out.push(`${pad(hs[i])}–${pad((hs[j] + 1) % 24)}`); i = j + 1; }
  return out.join('、');
}
const T = (label, x) => ({ label, in: x.p, out: x.c, cr: x.cr ? x.cr : null });
export function fastTiers(src) {
  let m = ONE.exec(src);
  if (m) { const x = coefs(m[2]); return x ? [T('标准档', x)] : undefined; }
  m = LEN2.exec(src);
  if (m) {
    const a = coefs(m[3]), b = coefs(m[5]); if (!a || !b) return undefined;
    if (a.p === b.p && a.c === b.c && a.cr === b.cr) return [T('标准档', a)];
    const k = Number(m[1]) / 1000; return [T(`≤${k}K`, a), T(`>${k}K`, b)];
  }
  m = TIMED.exec(src);
  if (m && !/\b(p|c|cr|cc|cc1h|len|param)\b/.test(m[3])) {
    const x = coefs(m[2]); if (!x) return undefined;
    let ast; try { ast = parse(m[3]); } catch { return undefined; }
    const by = new Map();
    for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) {
      const k = Number(evaluate(ast, { vars: {}, hourSH: h, weekdaySH: w, tiers: [] }));
      if (!Number.isFinite(k)) return undefined;
      if (!by.has(k)) by.set(k, []); by.get(k).push([w, h]);
    }
    if (by.size === 1) { const k = [...by.keys()][0]; return [T('标准档', { p: x.p * k, c: x.c * k, cr: x.cr * k })]; }
    const groups = [...by].sort((a, b) => b[1].length - a[1].length);
    const minK = Math.min(...by.keys());
    return groups.map(([k, slots], idx) => {
      const name = (x.p * k) > (x.p * minK) ? '高峰' : '闲时';
      let label;
      if (idx === 0) label = `${name}（其余时段）`;
      else {
        const days = new Set(slots.map(s => s[0])), hours = new Set(slots.map(s => s[1]));
        const dayTxt = days.size === 7 ? '' : ([...days].every(d => d >= 1 && d <= 5) ? '工作日 ' : ([...days].every(d => d === 0 || d === 6) ? '周末 ' : '部分日期 '));
        label = `${name}（北京时间 ${dayTxt}${hours.size === 24 ? '全天' : hourRanges(hours)}）`;
      }
      return T(label, { p: x.p * k, c: x.c * k, cr: x.cr * k });
    });
  }
  return undefined;
}

export default {
  id: ID, url: BASE + '/api/pricing',
  async run({ today }) {
    const [api, st] = await Promise.all([getJSON(BASE + '/api/pricing'), getJSON(BASE + '/api/status').catch(() => null)]);
    if (!api || !Array.isArray(api.data)) throw new Error('unexpected response shape');
    const sd = (st && st.data) || {};
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
    if (sd.usd_exchange_rate != null && sd.usd_exchange_rate !== 1) throw new Error('usd_exchange_rate changed: ' + sd.usd_exchange_rate);
    const qpu = sd.quota_per_unit || 1000000;
    const RF = 1e6 / qpu; // ratio-priced models: $/1M = model_ratio × 1e6 / quota_per_unit
    const gr = api.group_ratio || {}, ug = api.usable_group || {};
    const memo = new Map();
    const tiersOf = (m) => {
      if ((m.quota_type || 0) !== 0 || m.billing_mode === 'price') return null;
      if (m.billing_mode === 'tiered_expr' && m.billing_expr) {
        let r = memo.get(m.billing_expr);
        if (r === undefined) {
          try { r = fastTiers(m.billing_expr) || exprTiers(m.billing_expr).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null })); } catch { r = null; }
          memo.set(m.billing_expr, r);
        }
        return r;
      }
      if (!m.model_ratio) return null;
      const i = m.model_ratio * RF;
      return [{ label: '标准档', in: i, out: i * (m.completion_ratio || 1), cr: m.cache_ratio != null ? i * m.cache_ratio : null }];
    };
    const rows = []; const seen = new Set(); let skipped = 0, filtered = 0, excluded = 0;
    for (const m of api.data) {
      if (!keep(m.model_name)) { filtered++; continue; }
      const tiers = tiersOf(m);
      if (!tiers || !tiers.length) { skipped++; continue; }
      for (const g of m.enable_groups || []) {
        if (EXCLUDE_GROUP.test(g) || EXCLUDE_GROUP.test(ug[g] || '')) { excluded++; continue; }
        const k = (m.group_ratio && typeof m.group_ratio[g] === 'number') ? m.group_ratio[g] : gr[g];
        if (typeof k !== 'number' || !(k >= 0)) continue;
        for (const t of tiers) {
          const key = `${m.model_name}|${g}|${t.label}|${t.in}`; if (seen.has(key)) continue; seen.add(key);
          const f = v => (v == null ? null : Number((v * k).toPrecision(10)));
          const row = makeRow(ID, {
            sku: m.model_name, group: g, cond: `${g}；${t.label}`, sym: '¥', vals: [f(t.in), f(t.out), f(t.cr)], today,
            note: `页面价格列写 $ / 1M，站内说明美元人民币 1:1（100万额度=¥1），按人民币口径记 ¥，数字与页面相同；价格 = 档位价 × 本卡分组倍率（${g} ${k}x）`,
            label: LABEL, source: SOURCE,
          });
          row.values[10] = RECHARGE;
          rows.push(row);
        }
      }
    }
    return { rows, skipped, info: { filtered_out_by_whitelist: filtered, excluded_group_rows: excluded, quota_per_unit: qpu, entries: api.data.length } };
  },
};
