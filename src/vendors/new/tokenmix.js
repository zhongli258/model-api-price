// TokenMix (tokenmix.ai): public JSON https://api.tokenmix.ai/api/models?per_page=500&sort=popular (the /pricing page's data).
// input_price / output_price are $ / 1M (the price the page shows; original_* = list price). Chat models only. When
// dynamic_pricing.tiers has more than one tier, one row per tier (label_zh). No cache-read price is published. No groups.
import { getJSON, row, keep, num, NOGROUP } from './_v10c.js';

const ID = 'tokenmix', URL = 'https://api.tokenmix.ai/api/models?per_page=500&sort=popular';
const LABEL = '[TokenMix](https://tokenmix.ai/)';
const SOURCE = '[价格页](https://tokenmix.ai/pricing) · [公开 API](https://api.tokenmix.ai/api/models)';
const RECHARGE = '无订阅费，$1 起充（无汇率比例）';
const NOTE = '页面显示 $ / 1M tokens（公开 API input_price / output_price，为折后实收价）';
const TL = { standard: '标准档', long_context: '长上下文档', All: '标准档', '全部': '标准档' };

export default {
  id: ID, url: URL,
  async run({ today }) {
    const j = await getJSON(URL);
    const list = j.data;
    if (!Array.isArray(list)) throw new Error('unexpected response shape');
    if (j.meta && j.meta.total_pages > 1) throw new Error('more than one page: ' + j.meta.total);
    const rows = []; let skipped = 0, filtered = 0;
    for (const m of list) {
      if (m.model_type !== 'chat' || (m.status != null && m.status !== 1)) { filtered++; continue; }
      if (!keep(m.model_id)) { filtered++; continue; }
      const T = (m.dynamic_pricing && m.dynamic_pricing.tiers || []).filter(t => !t.unit || t.unit === 'million_tokens');
      const tiers = T.length > 1
        ? T.map(t => ({ label: TL[t.label_zh] || TL[t.label_en] || t.label_zh || t.label_en, in: num(t.input_price), out: num(t.output_price) }))
        : [{ label: '标准档', in: num(m.input_price), out: num(m.output_price) }];
      let n = 0;
      for (const t of tiers) {
        if (t.in == null && t.out == null) continue;
        const disc = m.original_input_price && t === tiers[0] && T.length <= 1 ? `；官方价 $${m.original_input_price}/$${m.original_output_price}` : '';
        rows.push(row(ID, RECHARGE, {
          sku: m.model_id, group: NOGROUP, cond: t.label, sym: '$', vals: [t.in, t.out, null], today, note: NOTE + disc, label: LABEL, source: SOURCE,
        }));
        n++;
      }
      if (!n) skipped++;
    }
    return { rows, skipped, info: { models: list.length, filtered_out: filtered } };
  },
};
