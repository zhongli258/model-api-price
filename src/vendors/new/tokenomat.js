// Tokenomat (tokenomat.ai): Next.js page /models server-renders one table (Model · Input · Output · Cache read · Cache write · Context · Agent step),
// USD per 1M tokens ("developer prices, no markup"). Long-context surcharge is a text line under the model name, e.g.
// "Requests over 272K input tokens (cache included): all input ×2, output ×1.5" / "…100K…: input and output ×5" → second tier row.
// No groups → one row per model (+ surcharge tier). 1 subrequest.
import { getText, row, keep, money, decodeEntities } from './_util.js';

const URL = 'https://tokenomat.ai/models';
const LABEL = '[Tokenomat](https://tokenomat.ai/)';
const SOURCE = `[价格表](${URL})`;
const RECHARGE = '未找到公开比例';

export function parseTable(html) {
  const i = html.indexOf('<tbody'), j = html.indexOf('</tbody>', i);
  if (i < 0 || j < 0) return [];
  const out = [];
  for (const tr of html.slice(i, j).split('</tr>')) {
    const id = (/<code[^>]*>([^<]+)<\/code>/.exec(tr) || [])[1];
    if (!id) continue;
    const n = [...tr.matchAll(/<td class="tm-num[^"]*">([^<]*)/g)].map(x => x[1]);
    const status = (/title="([^"]+)"/.exec(tr) || [])[1] || '';
    const sur = (/(Requests over[^<]*)/.exec(tr) || [])[1];
    out.push({ id: id.trim(), in: money(n[0] || ''), out: money(n[1] || ''), cr: money(n[2] || ''), cw: money(n[3] || ''), ctx: n[4], status: decodeEntities(status), sur: sur && decodeEntities(sur).trim() });
  }
  return out;
}

/** "Requests over 272K input tokens (…): all input ×2, output ×1.5" → {th:'272K', fin:2, fout:1.5} */
export function surcharge(s) {
  if (!s) return null;
  const th = (/over\s+([0-9.]+\s*[KM])/i.exec(s) || [])[1];
  const both = /input and output\s*×\s*([0-9.]+)/i.exec(s);
  if (both) return { th, fin: +both[1], fout: +both[1] };
  const fin = (/input\s*×\s*([0-9.]+)/i.exec(s) || [])[1], fout = (/output\s*×\s*([0-9.]+)/i.exec(s) || [])[1];
  if (!fin && !fout) return null;
  return { th, fin: fin ? +fin : 1, fout: fout ? +fout : 1 };
}

export default {
  id: 'tokenomat', url: URL,
  async run({ today }) {
    const list = parseTable(await getText(URL));
    if (!list.length) throw new Error('model table not found (layout changed?)');
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of list) {
      if (!keep(m.id)) { filtered++; continue; }
      if (m.in == null && m.out == null) { skipped++; continue; }
      const st = /unavailable/i.test(m.status) ? '；页面标示 Temporarily unavailable（暂不可用）' : '';
      const base = `页面显示 $ / 1M tokens（开发者官方价、无加价）；缓存写入 $${m.cw ?? '-'}/1M；上下文 ${m.ctx || '-'}${st}`;
      const s = surcharge(m.sur);
      const push = (cond, k, extra) => rows.push(row('tokenomat', RECHARGE, {
        sku: m.id, group: '默认（无分组）', cond, sym: '$',
        vals: [m.in == null ? null : m.in * k.fin, m.out == null ? null : m.out * k.fout, m.cr == null ? null : m.cr * k.fin], today,
        note: base + extra, label: LABEL, source: SOURCE,
      }));
      if (s) {
        push(`≤${s.th} 输入`, { fin: 1, fout: 1 }, `；长上下文加价：${m.sur}`);
        push(`>${s.th} 输入（长上下文加价）`, s, `；本档 = 标准价 × 页面所列倍数（输入 ×${s.fin}、输出 ×${s.fout}；缓存读取按输入倍数推算）：${m.sur}`);
      } else push('标准档', { fin: 1, fout: 1 }, '');
    }
    return { rows, skipped, info: { models_on_page: list.length, filtered_non_whitelist: filtered } };
  },
};
