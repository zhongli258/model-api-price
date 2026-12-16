// 橙苏打 OrangeSoda (oslovelace.com): public catalog JSON behind /models (no login): /catalog/models.json,
// prices[] = {key: input|output|cache_read|cache_write, cny}, CNY per 1M tokens; tiers[] = long-context tier with thresholdInputTokens.
// Skipped: per-call models and rows whose prices are all ¥0 (Grok 4.5/4.6/4.7 show ¥0/¥0 — anomaly, not free). 1 subrequest.
import { getJSON, row, keep } from './_util.js';

const URL = 'https://oslovelace.com/catalog/models.json';
const LABEL = '[橙苏打 OrangeSoda](https://oslovelace.com/)';
const SOURCE = '[模型广场](https://oslovelace.com/models) · [公开 JSON](https://oslovelace.com/catalog/models.json)';
const RECHARGE = '未找到公开比例';

const pick = (prices, k) => { const p = (prices || []).find(x => x.key === k); const v = p ? parseFloat(p.cny) : NaN; return Number.isFinite(v) ? v : null; };
const fmtK = n => (n % 1000 === 0 ? `${n / 1000}K` : String(n));

export default {
  id: 'orangesoda', url: URL,
  async run({ today }) {
    const api = await getJSON(URL);
    if (!api || !Array.isArray(api.models)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0; const zero = [];
    for (const m of api.models) {
      if (!keep(m.id)) { filtered++; continue; }
      if (m.billingMode && m.billingMode !== 'per_token') { skipped++; continue; }
      const v = ['input', 'output', 'cache_read'].map(k => pick(m.prices, k));
      if (!v[0] && !v[1]) { skipped++; zero.push(m.id); continue; }
      const cw = pick(m.prices, 'cache_write');
      const promo = m.promotion ? `；${m.promotion.label || '促销'}：促销倍率 ${m.promotion.saleMultiplier}（原倍率 ${m.promotion.regularMultiplier}），页面价为促销价` : '';
      const avail = m.availability && m.availability !== 'available' ? `；状态 ${m.availability}` : '';
      const note = `页面显示 ¥ / 100万 tokens${cw != null ? `；缓存写入 ¥${cw}/1M` : ''}${promo}${avail}`;
      const tiers = (m.tiers || []).filter(t => t && t.thresholdInputTokens);
      const th = tiers.length ? tiers[0].thresholdInputTokens : null;
      const push = (cond, vals, extra = '') => rows.push(row('orangesoda', RECHARGE, {
        sku: m.id, group: '默认（无分组）', cond, sym: '¥', vals, today, note: note + extra, label: LABEL, source: SOURCE,
      }));
      push(th ? `≤${fmtK(th)} 输入` : '标准档', v);
      for (const t of tiers) push(`>${fmtK(t.thresholdInputTokens)} 输入`, ['input', 'output', 'cache_read'].map(k => pick(t.prices, k)), `；${t.label || ''}`);
    }
    return { rows, skipped, info: { models: api.models.length, quotedAt: api.quotedAt, filtered_non_whitelist: filtered, zero_price_skipped: zero } };
  },
};
