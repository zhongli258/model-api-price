// TokenFlow365 (v17, 2026-11-29): per-group prices from the console's public catalog JSON.
// Source: GET https://console.tokenflow365.com/api/catalog (no login; scope "public", currency USD) ->
//   { groups:[{id,name,ratio}], models:[{id, group_ids, price:{status, tiers:[{label, conditions:[{text,matches}], unit, rates:{input,output,cache_read,...}}]}}] }
// The console model page (/models/<id>, login required) shows for each group of the model: rate × group ratio, in $ / 1M
// (formatter: ≥0.01 → up to 8 decimals; <0.01 → 6 significant digits). No ¥ view exists on the console (checked 2026-11-29).
// One row per (model, group the model lists, tier). Groups with no usable ratio, or listed by no model (e.g. Claude-MAX-企业,
// 暂无线路), produce no rows. price.status "unavailable" (此模型暂未定价) and per-request (unit "request") tiers are skipped.
// Browser-verified 2026-11-29 (signed-in account 注册账号): gpt-5.6 / claude-opus-5-5 / deepseek-v4.1-flash × 2 groups each = page.
import { getJSON, makeRow } from '../../lib/common.js';
import { whitelistFamily } from '../../lib/whitelist.js';
import { withRecharge } from './_v10_newapi_ext.js';

const ID = 'tokenflow365';
const URL = 'https://console.tokenflow365.com/api/catalog';
const LABEL = '[TokenFlow365](https://tokenflow365.com/)';
const SOURCE = '[控制台模型广场](https://console.tokenflow365.com/models)（需登录）· [公开目录 API](https://console.tokenflow365.com/api/catalog) · [官方帖](https://linux.do/t/topic/3264685)';
const RECHARGE = '1:1（人民币）';

// same display rounding as the console's price formatter
const disp = v => (v == null || !Number.isFinite(v) ? null : v === 0 || v >= 0.01 ? Number(v.toFixed(8)) : Number(v.toPrecision(6)));
const kfmt = n => (n % 1e6 === 0 ? `${n / 1e6}M` : n % 1000 === 0 ? `${n / 1000}K` : String(n));

function tierLabel(t, n) {
  const cs = t.conditions || [];
  if (!cs.length) return n > 1 ? t.label : '标准档';
  const ctx = cs.map(c => {
    const m = /Token\s*(≤|<|≥|>)\s*([\d,]+)/.exec(c.text || '');
    if (!m || cs.length > 1) return null;
    const N = Number(m[2].replace(/,/g, ''));
    const inv = { '≤': '>', '<': '≥', '≥': '<', '>': '≤' };
    return (c.matches === false ? inv[m[1]] : m[1]) + kfmt(N);
  });
  if (ctx.every(Boolean)) return ctx.join('，');
  return t.label; // e.g. 高峰时段 / 空闲时段 (condition text goes to the note)
}

export default {
  id: ID, url: URL,
  async run({ today }) {
    const d = (await getJSON(URL)).data;
    if (!d || !Array.isArray(d.groups) || !Array.isArray(d.models)) throw new Error('unexpected catalog shape');
    if (d.currency && d.currency !== 'USD') throw new Error('catalog currency changed: ' + d.currency);
    const groups = d.groups.filter(g => typeof g.ratio === 'number' && Number.isFinite(g.ratio) && g.ratio >= 0);
    const rows = []; let skipped = 0, filtered = 0; const reasons = {};
    const skip = r => { skipped++; reasons[r] = (reasons[r] || 0) + 1; };
    const usedGroups = new Set();
    for (const m of d.models) {
      const sku = m.id || m.name;
      if (!whitelistFamily(sku)) { filtered++; continue; }
      const p = m.price || {};
      if (p.status !== 'known' || !Array.isArray(p.tiers) || !p.tiers.length) { skip('unpriced/unavailable'); continue; }
      const tiers = p.tiers.filter(t => t.unit === 'million_tokens' && t.rates && typeof t.rates.input === 'number');
      if (!tiers.length) { skip('not token-priced'); continue; }
      const gs = groups.filter(g => (m.group_ids || []).includes('all') || (m.group_ids || []).includes(g.id));
      if (!gs.length) { skip('no usable group'); continue; }
      for (const g of gs) {
        usedGroups.add(g.id);
        const gname = g.name && g.name !== g.id ? `${g.id}（${g.name}）` : g.id;
        for (const t of tiers) {
          const lab = tierLabel(t, tiers.length);
          const r = t.rates; const f = v => (typeof v === 'number' ? disp(v * g.ratio) : null);
          const condTxt = (t.conditions || []).length && lab === t.label ? `；条件：${t.conditions.map(c => (c.matches === false ? '不满足 ' : '') + c.text).join('；')}` : '';
          rows.push(withRecharge(makeRow(ID, {
            sku, group: gname, cond: `${gname}；${lab}`, sym: '$', vals: [f(r.input), f(r.output), f(r.cache_read)], today,
            note: `控制台模型页按分组显示 $ / 1M = 基础价 × 分组倍率（${g.id} ×${g.ratio}；基础价 $${r.input}/$${r.output}${typeof r.cache_read === 'number' ? '/$' + r.cache_read : ''}）${condTxt}`,
            label: LABEL, source: SOURCE,
          }), RECHARGE));
        }
      }
    }
    if (!rows.length && !filtered) throw new Error('no rows parsed (catalog changed?)');
    return {
      rows, skipped,
      info: {
        filtered_out_by_whitelist: filtered, skip_reasons: reasons, catalog_version: String(d.version || '').slice(0, 12),
        groups: groups.map(g => `${g.id} ×${g.ratio}`).join(', '),
        groups_without_models: groups.filter(g => !d.models.some(m => (m.group_ids || []).includes(g.id))).map(g => g.id),
        groups_used: [...usedGroups].length,
      },
    };
  },
};
