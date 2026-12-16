// APIMaster (apimaster.ai): marketplace of channels per model. Model list = public New-API /api/pricing (model_name, no login);
// per-model channel prices = /api/marketplace-data?model=<id> → items[] {channel_id, client_exclusive, user_price (input $/1M),
// actual_output_user_price, official_*_price, status}. The marketplace cards show user_price / actual_output_user_price in USD per 1M.
// One row per model = cheapest active (status 1) channel open to all clients, plus a row for a cheaper client-exclusive channel
// (e.g. "codex") when there is one. No cache price published. ≤ 1 + 45 subrequests (aborts above that).
import { getJSON, row, keep } from './_util.js';

const BASE = 'https://apimaster.ai';
const LABEL = '[APIMaster](https://apimaster.ai/)';
const RECHARGE = '未找到公开比例';
const MAX = 45;

export function pickChannels(items) {
  const act = (items || []).filter(x => x && x.status === 1 && Number.isFinite(+x.user_price) && +x.user_price > 0);
  const by = (a, b) => a.user_price - b.user_price || (a.actual_output_user_price - b.actual_output_user_price);
  const open = act.filter(x => !x.client_exclusive).sort(by);
  const excl = act.filter(x => x.client_exclusive).sort(by);
  const out = [];
  if (open[0]) out.push({ c: open[0], kind: 'open' });
  if (excl[0] && (!open[0] || excl[0].user_price < open[0].user_price)) out.push({ c: excl[0], kind: 'excl' });
  return { out, nActive: act.length, nOpen: open.length };
}

export default {
  id: 'apimaster', url: BASE + '/api/pricing',
  async run({ today }) {
    const api = await getJSON(BASE + '/api/pricing');
    if (!api || !Array.isArray(api.data)) throw new Error('unexpected /api/pricing shape');
    const ids = [...new Set(api.data.map(m => m.model_name).filter(Boolean))];
    const targets = ids.filter(keep);
    if (targets.length > MAX) throw new Error(`too many whitelisted models for the subrequest budget: ${targets.length}`);
    const res = await Promise.all(targets.map(id => getJSON(`${BASE}/api/marketplace-data?model=${encodeURIComponent(id)}`).then(d => ({ id, d }), e => ({ id, e }))));
    const rows = []; let skipped = 0; const errors = [];
    for (const { id, d, e } of res) {
      if (e || !d || !d.success) { skipped++; errors.push(`${id}: ${e ? e.message : 'success=false'}`); continue; }
      const { out, nActive, nOpen } = pickChannels(d.items);
      if (!out.length) { skipped++; continue; }
      for (const { c, kind } of out) {
        const cond = kind === 'open' ? `最低价渠道 #${c.channel_id}（共 ${nOpen} 个通用可用渠道）` : `仅限 ${c.client_exclusive} 客户端渠道 #${c.channel_id}（更低价）`;
        rows.push(row('apimaster', RECHARGE, {
          sku: id, group: `渠道 #${c.channel_id}${c.client_exclusive ? `（${c.client_exclusive} 专用）` : ''}`, cond, sym: '$',
          vals: [+c.user_price, Number.isFinite(+c.actual_output_user_price) ? +c.actual_output_user_price : null, null], today,
          note: `marketplace 卡片显示 USD / 1M（官方价 $${c.official_input_price}/$${c.official_output_price}；共 ${nActive} 个可用渠道，取最低价）；页面不显示缓存价`,
          label: LABEL, source: `[模型市场](${BASE}/) · [渠道数据](${BASE}/api/marketplace-data?model=${encodeURIComponent(id)})`,
        }));
      }
    }
    return { rows, skipped, info: { models_listed: ids.length, fetched: targets.length, errors: errors.slice(0, 5) } };
  },
};
