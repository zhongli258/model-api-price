// OpenRouter: model page = /api/v1/models pricing ($ per token ×1e6). Text-output, paid models only (free $0 routes skipped).
import { getJSON, makeRow } from '../lib/common.js';

const API = 'https://openrouter.ai/api/v1/models';

export default {
  id: 'openrouter', url: API,
  async run({ today }) {
    const d = (await getJSON(API)).data;
    if (!Array.isArray(d)) throw new Error('unexpected response shape');
    const rows = []; let skipped = 0;
    for (const m of d) {
      const p = m.pricing || {};
      const outs = (m.architecture && m.architecture.output_modalities) || ['text'];
      const pi = Number(p.prompt), po = Number(p.completion);
      if (!outs.includes('text') || !Number.isFinite(pi) || !Number.isFinite(po) || pi < 0 || po < 0 || (pi === 0 && po === 0)) { skipped++; continue; } // free (:free) routes skipped
      const cr = p.input_cache_read != null ? Number(p.input_cache_read) * 1e6 : null;
      rows.push(makeRow('openrouter', {
        sku: m.id, group: '默认（站点无分组）', cond: 'Standard routing；官网模型详情页', sym: '$', vals: [pi * 1e6, po * 1e6, cr], today,
        note: '页面显示 $ / 1M tokens（openrouter.ai 模型页 = /api/v1/models 定价）',
        source: `[OpenRouter 模型页](https://openrouter.ai/${m.id})`,
      }));
    }
    return { rows, skipped };
  },
};
