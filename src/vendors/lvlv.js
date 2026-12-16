// LvLv: the page (lvlv.lol/model-plaza/data.json) shows final $ / 1M (= 原价 × 分组倍率).
// >272K: page value = price × lc multipliers when the page marks long context; otherwise (v5) the API interval price × group rate.
import { getJSON, makeRow } from '../lib/common.js';
import { sub2apiTiers, isTokenPricing } from '../lib/sub2api.js';

const PAGE = 'https://lvlv.lol/model-plaza/data.json';
const API = 'https://lvlv.lol/api/v1/model-plaza';

export default {
  id: 'lvlv', url: PAGE,
  async run({ today }) {
    const [D, apiRaw] = await Promise.all([getJSON(PAGE), getJSON(API).catch(() => null)]);
    if (!Array.isArray(D.groups)) throw new Error('unexpected page data');
    const apiGroups = (apiRaw && apiRaw.data && apiRaw.data.groups) || [];
    const norm = s => String(s).replace(/\s+/g, '');
    const apiGroup = name => apiGroups.find(g => g.name === name) ||
      apiGroups.find(g => norm(name).length > 4 && (norm(name).startsWith(norm(g.name)) || norm(g.name).startsWith(norm(name))));
    const rows = []; let skipped = 0;
    for (const g of D.groups) {
      const ag = apiGroup(g.name);
      for (const m of g.models || []) {
        if (m.kind !== 'token' || !m.price) { skipped++; continue; }
        const p = m.price;
        const base = `页面显示 $ / 1M（价格 = 原价 × 分组倍率 ${g.rate}x）`;
        let long = null, longNote = '';
        if (m.lc) {
          long = [p.in * (m.lc.in ?? 1), p.out * (m.lc.out ?? 1), p.cr == null ? null : p.cr * (m.lc.in ?? 1)];
          longNote = `；>${m.lc.th / 1000}K = 页面标注长上下文倍率（输入×${m.lc.in}、输出×${m.lc.out}）`;
        } else if (ag) {
          const am = (ag.models || []).find(x => x.name === m.name);
          const tiers = am && isTokenPricing(am.pricing) ? sub2apiTiers(am.pricing) : [];
          const t = tiers.find(x => x.label.startsWith('>'));
          if (t) {
            const f = v => (v == null ? null : v * 1e6 * ag.rate_multiplier);
            long = [f(t.in), f(t.out), f(t.cr)];
            longNote = '；页面只标注“长上下文”、不显示 >272K 单价，此行为 API 阶梯价';
          }
        }
        rows.push(makeRow('lvlv', { sku: m.name, group: g.name, cond: long ? '≤272K' : '标准档', sym: '$', vals: [p.in, p.out, p.cr ?? null], today, note: base }));
        if (long) rows.push(makeRow('lvlv', { sku: m.name, group: g.name, cond: '>272K（整单长上下文）', sym: '$', vals: long, today, note: base + longNote }));
      }
    }
    return { rows, skipped };
  },
};
