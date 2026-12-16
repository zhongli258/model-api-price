// OhMyGPT (ohmygpt.com): public catalog JSON https://api.ohmygpt.com/v1/models (no key). Prices are Credits per 1M tokens,
// 1 USD = 250,000 Credits (openapi.json) → page $ = price_credits / 250000 (e.g. Claude Opus 5.5 1,100,000 → $4.40).
// One row per provider route (providers with identical pricing are merged), per variant / context tier / time window.
// Rules: only service_tier default (or none); batch/priority/flex, usage_kind and params rules are not the page's headline price.
// time_windows are UTC (shown converted to 北京时间), weekdays are Beijing time; valid_from/valid_until evaluated at run time.
import { getJSON, row, keep } from './_util.js';
import { tierLabelOfRange } from '../../lib/common.js';

const API = 'https://api.ohmygpt.com/v1/models';
const CPU = 250000; // credits per USD
const RECHARGE = '未找到公开比例';
const LABEL = '[OhMyGPT](https://www.ohmygpt.com/)';

function pick(items) {
  const o = {};
  for (const it of items) {
    if (it.kind === 'text.input') o.in = it.price_credits / CPU;
    else if (it.kind === 'text.output') o.out = it.price_credits / CPU;
    else if (it.kind === 'text.input.cached') o.cr = it.price_credits / CPU;
  }
  return o;
}
const k = n => (n % 1000 === 0 ? `${n / 1000}K` : `${n}`);
const bj = hm => { const [h, m] = hm.split(':').map(Number); return `${String((h + 8) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
const WD = { monday: '一', tuesday: '二', wednesday: '三', thursday: '四', friday: '五', saturday: '六', sunday: '日' };

function condLabel(c) {
  const parts = [];
  if (c.max_input != null || c.min_input != null) {
    if (c.min_input != null && c.max_input != null) parts.push(`${k(c.min_input)}–${k(c.max_input)} 输入`);
    else if (c.max_input != null) parts.push(`<${k(c.max_input)} 输入`);
    else parts.push(`≥${k(c.min_input)} 输入`);
  }
  if (c.time_windows && c.time_windows.length) {
    const w = c.weekdays && c.weekdays.length ? `周${c.weekdays.map(d => WD[d] || d).join('')} ` : '';
    parts.push(`${w}北京时间 ${c.time_windows.map(t => `${bj(t.start)}–${bj(t.end)}`).join('、')}${c.exclude_ranges ? '（法定节假日除外）' : ''}`);
  }
  return parts.join('；') || '标准档';
}

/** [{label, in, out, cr}] in USD / 1M for one pricing config */
export function scenarios(p, now) {
  if (!p || !p.mode) return [];
  const out = [];
  const push = (label, items) => { const o = pick(items); if (o.in != null && o.out != null) out.push({ label, ...o }); };
  if (p.mode === 'flat') push('标准档', p.flat || []);
  else if (p.mode === 'variant') for (const v of p.variants || []) push(v.name === 'default' ? '标准档' : `${v.name} 档`, v.items || []);
  else if (p.mode === 'tiered') {
    let lo = 0;
    for (const t of p.tiered || []) { push(tierLabelOfRange(lo, t.up_to || 0), t.items || []); lo = t.up_to || 0; }
  } else if (p.mode === 'rules') {
    const base = []; const groups = new Map();
    for (const r of p.rules || []) {
      const c = r.condition;
      if (!c) { base.push(r); continue; }
      if (c.service_tier && c.service_tier !== 'default') continue;
      if (c.usage_kind || c.params) continue;
      if (c.valid_from && Date.parse(c.valid_from) > now) continue;
      if (c.valid_until && Date.parse(c.valid_until) <= now) continue;
      const { service_tier, valid_from, valid_until, ...rest } = c;
      const key = JSON.stringify(rest);
      if (!groups.has(key)) groups.set(key, { c: rest, items: [] });
      groups.get(key).items.push(r);
    }
    const hasPlain = groups.has('{}');
    const plain = hasPlain ? groups.get('{}').items : [];
    // currently-valid time-bound rules without other conditions override the unconditional ones
    const bm = new Map(); for (const r of base) bm.set(r.kind, r); for (const r of plain) bm.set(r.kind, r);
    const baseItems = [...bm.values()];
    // overlay: conditional items override the unconditional ones of the same kind
    const merged = (items) => { const m = new Map(); for (const r of baseItems) m.set(r.kind, r); for (const r of items) m.set(r.kind, r); return [...m.values()]; };
    const conds = [...groups.entries()].filter(([key]) => key !== '{}');
    const baseO = pick(baseItems);
    if (baseO.in != null && baseO.out != null) push(conds.some(([, g]) => g.c.time_windows) ? '其余时段' : '标准档', baseItems);
    for (const [, g] of conds) push(condLabel(g.c), merged(g.items));
  }
  return out;
}

export default {
  id: 'ohmygpt', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const now = Date.now();
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of d) {
      if (m.service && m.service !== 'llm') { filtered++; continue; }
      if (!keep(m.id)) { filtered++; continue; }
      const provs = (m.providers || []).filter(p => p.pricing);
      const routes = provs.length ? provs.map(p => ({ name: p.display_name || p.provider, pricing: p.pricing })) : [{ name: '默认路由', pricing: m.pricing }];
      // merge providers with identical pricing
      const byPrice = new Map();
      for (const r of routes) {
        const key = JSON.stringify(r.pricing);
        if (!byPrice.has(key)) byPrice.set(key, { names: [], pricing: r.pricing });
        byPrice.get(key).names.push(r.name);
      }
      let any = false;
      for (const { names, pricing } of byPrice.values()) {
        const sc = scenarios(pricing, now);
        for (const t of sc) {
          any = true;
          const grp = names.join(' / ');
          rows.push(row('ohmygpt', RECHARGE, {
            sku: m.id, group: grp, cond: `${grp}；${t.label}`, sym: '$', vals: [t.in, t.out, t.cr ?? null], today,
            note: `页面显示 $ / 1M tokens；price_credits ÷ 250,000（1 USD = 250,000 Credits）；按供应商线路分行${byPrice.size > 1 ? '（页面总价显示为各供应商区间）' : ''}`,
            label: LABEL,
            source: `[模型页](https://www.ohmygpt.com/models/${m.id}) · [公开 API](https://api.ohmygpt.com/v1/models)`,
          }));
        }
      }
      if (!any) skipped++;
    }
    return { rows, skipped, info: { filtered_non_whitelist_or_non_llm: filtered } };
  },
};
