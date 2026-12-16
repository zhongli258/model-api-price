// Aimyria (aimyria.com): public JSON behind /models: /api/v1/model-market/catalog (no login).
// data.groups[] (category chat/image) → rows[] {api_name, input_price "$5/M tokens", output_price, supported_groups[]}.
// Page price = official price × group effective_rate_multiplier (× family price_multiplier, currently 1), USD per 1M tokens.
// One row per model × public group; image/video categories skipped; api_name de-duplicated across families. No cache price published. 1 subrequest.
import { getJSON, row, keep } from './_util.js';

const URL = 'https://aimyria.com/api/v1/model-market/catalog';
const LABEL = '[Aimyria](https://aimyria.com/)';
const SOURCE = '[模型广场](https://aimyria.com/models) · [公开 API](https://aimyria.com/api/v1/model-market/catalog)';
const RECHARGE = '未找到公开比例';
const usd = s => { const m = /\$\s*([0-9]+(?:\.[0-9]+)?)/.exec(String(s || '')); return m ? +m[1] : null; };

export default {
  id: 'aimyria', url: URL,
  async run({ today }) {
    const api = await getJSON(URL);
    const G = api && api.data && api.data.groups;
    if (!Array.isArray(G)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0; const seen = new Set();
    for (const fam of G) {
      if (fam.enabled === false || (fam.category && fam.category !== 'chat')) continue;
      const pm = Number.isFinite(+fam.price_multiplier) && +fam.price_multiplier > 0 ? +fam.price_multiplier : 1;
      for (const r of fam.rows || []) {
        const id = r.api_name || r.model;
        if (!id || r.enabled === false) continue;
        if (!keep(id)) { filtered++; continue; }
        const pin = usd(r.input_price), pout = usd(r.output_price);
        if (pin == null && pout == null) { skipped++; continue; }
        for (const g of r.supported_groups || fam.supported_groups || []) {
          const key = id + '\u0000' + g.id;
          if (seen.has(key)) continue;
          seen.add(key);
          const k = (+g.effective_rate_multiplier || +g.rate_multiplier) * pm;
          if (!Number.isFinite(k) || k <= 0) continue;
          rows.push(row('aimyria', RECHARGE, {
            sku: id, group: g.name, cond: `${g.name}（${k}×）；${r.note ? r.note : '标准档'}`, sym: '$',
            vals: [shownAimyria(pin == null ? null : pin * k), shownAimyria(pout == null ? null : pout * k), null], today,
            note: `页面显示 $ / 1M = 官方价 $${pin}/$${pout} × 分组倍率 ${k}×（${fam.title || fam.id}）；页面不显示缓存价`, label: LABEL, source: SOURCE,
          }));
        }
      }
    }
    return { rows, skipped, info: { families: G.length, filtered_non_whitelist: filtered, version: api.data.version } };
  },
};

// v15: the page rounds what it shows — ≥ $1 to 2 decimals, below $1 to 4 decimals (e.g. 1.7325 → $1.73, 0.28875 → $0.2888)
function shownAimyria(x) {
  if (x == null || !Number.isFinite(x)) return null;
  const d = x >= 1 ? 2 : 4, f = 10 ** d;
  return Math.round(x * f + 1e-9) / f;
}
