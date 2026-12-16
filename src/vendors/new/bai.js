// B.AI (b.ai): no JSON; the official docs page (Docusaurus, static HTML) has the text-model standard price table in USD / 1M.
// Columns: Model | Input | Cache Write | Cache Read | Output | Web Search. "Off-Peak $x Peak $y" cells → two tiers;
// "Prompt up to / over N tokens" in the model cell → context tiers. Display names are turned into SKU-like ids for the whitelist/canon.
import { getText, row, keep, stripTags } from './_util.js';

const URL_ = 'https://docs.b.ai/llmservice/pricing-and-usage';
const RECHARGE = '额度换算：1 USD = 1,000,000 Credits（文档原文）；人民币充值比例未公开。[文档](https://docs.b.ai/llmservice/pricing-and-usage)';

const skuOf = name => name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9.\-]/g, '');
function cellPrices(html) {
  const t = stripTags(html);
  const off = /Off-Peak\s*\$\s*([\d.]+)/i.exec(t), peak = /(?<!Off-)Peak\s*\$\s*([\d.]+)/i.exec(t);
  if (off || peak) return { off: off ? +off[1] : null, peak: peak ? +peak[1] : null };
  const m = /\$\s*([\d.]+)/.exec(t);
  return { std: m ? +m[1] : null };
}

export function parseTable(html) {
  const i = html.indexOf('Text-Output Model Standard Pricing');
  if (i < 0) return null;
  const s = html.indexOf('<table', i), e = html.indexOf('</table>', s);
  const tb = html.slice(s, e);
  const out = [];
  for (const tr of tb.split('</tr>')) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1]);
    if (tds.length < 5) continue;
    // model cell may contain a context note ("Prompt up to 100,000 tokens") in a nested element
    const modelText = stripTags(tds[0]);
    const ctx = /Prompt\s+(up to|over)\s+([\d,]+)\s+tokens/i.exec(modelText);
    const name = (ctx ? modelText.slice(0, ctx.index) : modelText).trim();
    out.push({ name, ctx: ctx ? `${ctx[1].toLowerCase() === 'over' ? '>' : '≤'}${Number(ctx[2].replace(/,/g, '')) / 1000}K` : null,
      inp: cellPrices(tds[1]), cr: cellPrices(tds[3]), out: cellPrices(tds[4]) });
  }
  return out;
}

export default {
  id: 'bai', url: URL_,
  async run({ today }) {
    const t = parseTable(await getText(URL_));
    if (!t || !t.length) throw new Error('price table not found (docs layout changed?)');
    const rows = []; let skipped = 0, filtered = 0;
    for (const r of t) {
      const sku = skuOf(r.name);
      if (!keep(sku)) { filtered++; continue; }
      const tiers = r.inp.std != null || r.out.std != null
        ? [{ label: r.ctx || '标准档', i: r.inp.std, o: r.out.std, c: r.cr.std ?? null }]
        : [{ label: '闲时（Off-Peak）', i: r.inp.off, o: r.out.off, c: r.cr.off ?? null }, { label: '忙时（Peak）', i: r.inp.peak, o: r.out.peak, c: r.cr.peak ?? null }];
      for (const x of tiers) {
        if (x.i == null || x.o == null) { skipped++; continue; }
        rows.push(row('bai', RECHARGE, {
          sku, group: '标准参考价（文档）', cond: `官方牌价参考；${x.label}`, sym: '$', vals: [x.i, x.o, x.c], today,
          note: `文档显示 $ / 1M tokens（Text-Output Model Standard Pricing，按官方牌价的标准参考价；站内折扣分组价以平台为准）；文档名「${r.name}」`,
          label: '[B.AI](https://b.ai/)', source: `[定价文档](${URL_})`,
        }));
      }
    }
    return { rows, skipped, info: { table_rows: t.length, filtered_non_whitelist: filtered } };
  },
};
