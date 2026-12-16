// MidRelay (midrelay.com): docs page server-renders a "5. Pricing" table (section id="pricing"), USD per 1M tokens:
// Model · Input · Output · Cache read · Cache write · Official I/O · Save. No groups → one row per model. 1 subrequest.
import { getText, row, keep, money, stripTags } from './_util.js';

const URL = 'https://midrelay.com/en/docs';
const LABEL = '[MidRelay](https://midrelay.com/)';
const SOURCE = `[价格表](${URL}#pricing) · [官网](https://midrelay.com/en)`;
const RECHARGE = '未找到公开比例';

export function parsePricing(html) {
  const i = html.indexOf('id="pricing"');
  if (i < 0) return [];
  const j = html.indexOf('</table>', i);
  const seg = html.slice(html.indexOf('<tbody', i), j < 0 ? i + 60000 : j);
  const out = [];
  for (const tr of seg.split('</tr>')) {
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => stripTags(x[1]));
    if (c.length < 5 || !c[0]) continue;
    out.push({ id: c[0], in: money(c[1]), out: money(c[2]), cr: money(c[3]), cw: money(c[4]), official: c[5] || '', save: c[6] || '' });
  }
  return out;
}

export default {
  id: 'midrelay', url: URL,
  async run({ today }) {
    const list = parsePricing(await getText(URL));
    if (!list.length) throw new Error('#pricing table not found (layout changed?)');
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of list) {
      if (!keep(m.id)) { filtered++; continue; }
      if (m.in == null && m.out == null) { skipped++; continue; }
      rows.push(row('midrelay', RECHARGE, {
        sku: m.id, group: '默认（无分组）', cond: `标准档；缓存写入 $${m.cw ?? '-'}/1M`, sym: '$', vals: [m.in, m.out, m.cr], today,
        note: `页面显示 USD / 1M tokens（官方价 ${m.official}，页面标 ${m.save.replace('−', '-')}）`, label: LABEL, source: SOURCE,
      }));
    }
    return { rows, skipped, info: { models_on_page: list.length, filtered_non_whitelist: filtered } };
  },
};
