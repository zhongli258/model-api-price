// 302.AI: public JSON behind 302.ai/pricing → api.302.ai/products/price?tag=语言大模型 (no login).
// Each product has price_info[] (one entry per tier: description "≤ 272K" / "> 272K" / "闲时价格" / "高峰期价格 …").
// The page shows platform_* prices (= input_price × rate), USD per 1M tokens. SKU = product name (e.g. "sale/glm-5.3").
// Per-call (suffix "次") entries and all-zero service entries are skipped. 1 subrequest.
// v16 (user rule 2026-11-28: when a page offers both $ and ¥, use its ¥ numbers): the page's currency buttons $ / ￥ / 円 / ₽ (and the
// header USD$/CNY￥ switch) convert with GET api.302.ai/products/exchange ({usd:1, cny:6.64, …}); the page's convertPrice():
// E = price × rate; E === 0 ? 0 : |E| ≥ 1 ? toFixed(2) : toPrecision(3)  (applied to the unrounded platform price). +1 subrequest.
import { getJSON, row, keep } from './_util.js';

const URL = 'https://api.302.ai/products/price?page=1&page_size=2000&tag=' + encodeURIComponent('语言大模型');
const LABEL = '[302.AI](https://302.ai/)';
const SOURCE = '[价格页](https://302.ai/pricing) · [公开 API](https://api.302.ai/products/price?page=1&page_size=2000&tag=%E8%AF%AD%E8%A8%80%E5%A4%A7%E6%A8%A1%E5%9E%8B)';
const RECHARGE = '未找到公开比例';
const EXCH = 'https://api.302.ai/products/exchange';
export const pageFmt = (x, rate) => { if (x == null || !Number.isFinite(x)) return x; const E = x * rate; return E === 0 ? 0 : Math.abs(E) >= 1 ? parseFloat(E.toFixed(2)) : parseFloat(E.toPrecision(3)); };
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

export function tierLabel(desc) {
  const d = String(desc || '').split('\n')[0].replace(/[，,]\s*$/, '').replace(/\s+/g, ' ').trim();
  return !d || d === '-' ? '标准档' : d.length > 60 ? d.slice(0, 60) + '…' : d;
}

export default {
  id: 'ai302', url: URL,
  async run({ today }) {
    const [api, ex] = await Promise.all([getJSON(URL), getJSON(EXCH)]);
    const cny = Number(ex && ex.data && ex.data.cny);
    if (!(cny > 1 && cny < 20)) throw new Error('302 exchange rate missing/odd: ' + JSON.stringify(ex && ex.data));
    const P = api && api.data && api.data.products;
    if (!Array.isArray(P)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0, perCall = 0;
    for (const p of P) {
      if (!keep(p.name)) { filtered++; continue; }
      const tiers = (p.price_info || []).filter(pi => /tokens/i.test(pi.suffix || ''));
      perCall += (p.price_info || []).length - tiers.length;
      let n = 0;
      for (const pi of tiers) {
        const v = [num(pi.platform_input_price), num(pi.platform_output_price), num(pi.platform_cache_read_price)];
        if (!v[0] && !v[1]) continue;
        n++;
        const cw = num(pi.platform_cache_creation_price);
        const extra = [
          pi.name && pi.name !== p.name ? `计费模型 ${pi.name}` : '',
          pi.rate && pi.rate !== 1 ? `平台价 = 基础价 × ${pi.rate}` : '',
          cw ? `缓存写入 ¥${pageFmt(cw, cny)}/1M` : '',
          pi.special_pricing ? `特殊计价：${String(pi.special_pricing).replace(/\s+/g, ' ').slice(0, 80)}` : '',
        ].filter(Boolean).join('；');
        rows.push(row('ai302', RECHARGE, {
          sku: p.name, group: '默认（无分组）', cond: tierLabel(pi.description), sym: '¥', vals: v.map(x => pageFmt(x, cny)), today, // v16: page ￥ view (rate from /products/exchange, page rounding)
          note: `页面 ￥ 币种显示 / 1M tokens（platform 价 × 汇率 ${cny}，页面口径：1 USD ≈ CNY¥ ${cny}）${extra ? '；' + extra : ''}`, label: LABEL, source: SOURCE,
        }));
      }
      if (!n) skipped++;
    }
    return { rows, skipped, info: { cny_rate: cny, products: P.length, filtered_non_whitelist: filtered, per_call_entries_skipped: perCall } };
  },
};
