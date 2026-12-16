// LLMFly (llmfly.ai): Sub2API model plaza at app.llmfly.ai. Page shows $ / 1M = 官方价 × 分组倍率 (e.g. Claude Code 0.5x).
import { getJSON, row, keep } from './_util.js';
import { sub2apiTiers, isTokenPricing, peakNote } from '../../lib/sub2api.js';
const API = 'https://app.llmfly.ai/api/v1/model-plaza';
const RECHARGE = '未找到公开比例';
export default {
  id: 'llmfly', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!d || !Array.isArray(d.groups)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0, filtered = 0;
    for (const g of d.groups) {
      const rate = g.rate_multiplier;
      for (const m of g.models || []) {
        if (!keep(m.name)) { filtered++; continue; }
        const p = m.pricing || {};
        if (!isTokenPricing(p)) { skipped++; continue; }
        for (const t of sub2apiTiers(p)) {
          const f = v => (v == null ? null : v * 1e6 * rate);
          rows.push(row('llmfly', RECHARGE, {
            sku: m.name, group: g.name, cond: `${g.name}；${t.label}`, sym: '$', vals: [f(t.in), f(t.out), f(t.cr)], today,
            note: `页面显示 $ / 1M tokens；价格 = 官方价 × 分组倍率（本组 ${rate}x${peakNote(g)}）`,
            label: '[LLMFly](https://llmfly.ai/)',
            source: '[模型广场 API](https://app.llmfly.ai/api/v1/model-plaza) · [模型价格页](https://llmfly.ai/models/)',
          }));
        }
      }
    }
    return { rows, skipped, info: { filtered_non_whitelist: filtered, groups: d.groups.map(g => `${g.name} ${g.rate_multiplier}x`) } };
  },
};
