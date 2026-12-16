// EasyAPI (www.easyapi.com/pricing, Nuxt front end over a New-API fork at token.easyapi.com).
// Public JSON (no login): GET https://token.easyapi.com/pricing (New-API pricing shape: data[], group_ratio, usable_group)
//                     and GET https://token.easyapi.com/app-config (quota_display_type CNY, usd_exchange_rate).
// The page (models-pricing composable, re-fetched client side after the prerendered snapshot) shows ¥ / 1M:
//   v2 exprs  ("v2:tier(...)", coefficients already in ¥):     price = coef × 分组倍率 × model_discount
//   legacy exprs (tier(...) without "v2:", coefficients in $):  price = coef × 分组倍率 × model_discount × usd_exchange_rate
//   time-band multipliers (workday && hour windows ? F : 1, disjoint windows): the page headline is the off-peak (valley) price; peak = × F.
//   If a time band is a discount (valley factor < 1), the page does not apply model_discount on top (replicated).
// One row per (model, public group, time band). Only token-billed tiered_expr models are read; anything unparsed is skipped.
import { row, keep, getJSON, getText } from './_util.js';

const API = 'https://token.easyapi.com';
const LABEL = '[EasyAPI](https://www.easyapi.com/)';
const SOURCE = '[价格页](https://www.easyapi.com/pricing) · [公开 API](https://token.easyapi.com/pricing) · [站点配置](https://token.easyapi.com/app-config)';
const RECHARGE = '未公开（充值方式见登录后充值页）';

/** parse `[v2:] tier("label", p * A + c * B + cr * C ...) [* (COND ? F : 1)]*` → {label, p, c, cr, bands:[{cond, f}]} or null */
export function parseExpr(src) {
  let s = String(src || '').trim();
  const v2 = /^v2:/.test(s);
  if (v2) s = s.slice(3).trim();
  const t = /tier\(\s*"([^"]*)"\s*,\s*([^()]*)\)/.exec(s);
  if (!t) return null;
  // exactly one tier() call
  if (s.indexOf('tier(', t.index + 5) >= 0) return null;
  const coef = {};
  for (const term of t[2].split('+')) {
    const m = /^\s*([a-z0-9_]+)\s*\*\s*([0-9.eE+-]+)\s*$/.exec(term);
    if (!m) return null;
    coef[m[1]] = Number(m[2]);
  }
  // everything outside the tier(...) must be multiplicative time-band factors
  const rest = (s.slice(0, t.index) + s.slice(t.index + t[0].length)).replace(/\(\s*\)/g, '');
  const bands = [];
  const bandRe = /\*\s*\(\s*((?:workday|weekday|hour)\("[^"]*"\)[^?]*?)\?\s*([0-9.]+)\s*:\s*1\s*\)/g;
  let b;
  while ((b = bandRe.exec(rest))) bands.push({ cond: b[1].trim(), f: Number(b[2]) });
  const leftover = rest.replace(bandRe, '').replace(/[()\s]/g, '');
  if (leftover) return null;
  return { v2, label: t[1], p: coef.p, c: coef.c, cr: coef.cr, bands };
}

/** "workday("Asia/Shanghai") == 1 && hour("Asia/Shanghai") >= 9 && hour("Asia/Shanghai") < 12" → "工作日 09–12" */
function bandText(cond) {
  const wd = /workday\("[^"]*"\)\s*==\s*1/.test(cond) ? '工作日 ' : '';
  const lo = /hour\("[^"]*"\)\s*>=\s*(\d+)/.exec(cond), hi = /hour\("[^"]*"\)\s*<\s*(\d+)/.exec(cond);
  const pad = n => String(n).padStart(2, '0');
  return lo && hi ? `${wd}${pad(lo[1])}–${pad(hi[1])}` : cond;
}

export default {
  id: 'easyapi', url: API + '/pricing',
  async run({ today }) {
    const [api, cfg, html] = await Promise.all([getJSON(API + '/pricing'), getJSON(API + '/app-config'),
      getText('https://www.easyapi.com/pricing').catch(() => '')]);
    // v15: www.easyapi.com/pricing is a prerendered snapshot and keeps its build-time USD→CNY rate for legacy ($) exprs
    // (2026-11-28: page glm-5.3 ¥3.2048 = rate 6.68 while app-config says 6.65). Read the displayed input price per model and,
    // for legacy exprs, use the rate the page implies (rounded to 0.01, accepted only within ±3% of app-config).
    const shown = {};
    { const re = /<th scope="row"[^>]*><a href="\/model\/[^"]+"[^>]*>([^<]+)<\/a>[\s\S]*?<\/th><td[^>]*>¥([\d.,]+) \/ M/g; let x;
      while ((x = re.exec(html))) shown[x[1].trim()] = Number(x[2].replace(/,/g, '')); }
    if (!api || !Array.isArray(api.data)) throw new Error('unexpected /pricing response shape');
    const sd = (cfg && cfg.data) || cfg || {};
    if (sd.quota_display_type !== 'CNY') throw new Error('quota_display_type changed: ' + sd.quota_display_type);
    const rate = Number(sd.usd_exchange_rate) > 0 ? Number(sd.usd_exchange_rate) : 7;
    const gr = api.group_ratio || {}, ug = api.usable_group || {};
    const rows = []; let skipped = 0, filtered = 0; const reasons = {};
    const skip = r => { skipped++; reasons[r] = (reasons[r] || 0) + 1; };
    for (const m of api.data) {
      if (!keep(m.model_name)) { filtered++; continue; }
      if ((m.quota_type || 0) !== 0 || m.billing_mode !== 'tiered_expr') { skip('not token tiered_expr'); continue; }
      const e = parseExpr(m.billing_expr);
      if (!e || !(e.p > 0 || e.c > 0)) { skip('unparsed billing_expr'); continue; }
      const disc = Number(m.model_discount) > 0 ? Number(m.model_discount) : 1;
      // bands are disjoint time windows (e.g. 09–12 and 14–18), each multiplying the price: one peak row per distinct factor
      const byF = new Map();
      for (const b of e.bands) { const w = bandText(b.cond); byF.set(b.f, byF.has(b.f) ? byF.get(b.f) + '、' + w.replace(/^工作日 /, '') : w); }
      const discountBand = e.bands.some(b => b.f < 1);
      const groups = (m.enable_groups || []).filter(g => g in gr);
      if (!groups.length) { skip('no public group'); continue; }
      let mrate = rate, rateSrc = 'app-config';
      if (!e.v2 && shown[m.model_name] > 0 && e.p > 0) {
        const r = Math.round(shown[m.model_name] / (e.p * (discountBand ? 1 : disc) * gr[groups[0]]) * 100) / 100;
        if (Math.abs(r / rate - 1) < 0.03) { mrate = r; rateSrc = '价格页快照'; }
      }
      const k0 = (e.v2 ? 1 : mrate) * (discountBand ? 1 : disc);
      const tiers = e.bands.length
        ? [{ label: '低谷价（其余时段）', f: 1 }, ...[...byF].map(([f, w]) => ({ label: `${f > 1 ? '高峰价' : '优惠时段价'}（北京时间 ${w}）`, f }))]
        : [{ label: '标准档', f: 1 }];
      for (const g of groups) {
        const k = k0 * gr[g];
        const gl = ug[g] && ug[g] !== g ? `${ug[g]}（${g}）` : g;
        for (const t of tiers) {
          const f = v => (v == null || !(v > 0) ? null : shown4(v * k * t.f));
          rows.push(row('easyapi', RECHARGE, {
            sku: m.model_name, group: gl, cond: `${g} 分组；${t.label}`, sym: '¥', vals: [f(e.p), f(e.c), f(e.cr)], today,
            note: `页面显示 ¥ / 1M；价格 = ${e.v2 ? '表达式单价（¥）' : `表达式单价（$）× 汇率 ${mrate}（${rateSrc}）`} × 分组倍率 ${gr[g]}`
              + `${discountBand ? '' : ` × 折扣 ${disc}`}${t.f !== 1 ? ` × 高峰系数 ${t.f}` : ''}${e.bands.length ? '；页面主价为低谷价' : ''}`,
            label: LABEL, source: SOURCE,
          }));
        }
      }
    }
    return { rows, skipped, info: { filtered_out_by_whitelist: filtered, skip_reasons: reasons, usd_exchange_rate: rate, models: api.data.length } };
  },
};

// v15: the page prints prices with at most 4 decimals (glm-5.3 ¥3.2047976 → ¥3.2048, cache ¥0.8011994 → ¥0.8012)
function shown4(x) { return x >= 0.001 ? Math.round(x * 1e4 + 1e-7) / 1e4 : Number(x.toPrecision(2)); }
