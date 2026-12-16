// OpenOx (openox.tech): Next.js, no public JSON API. /models server-renders the catalog (RSC payload) and each
// /models/<id> page server-renders a 「分组生效价格」 table (group, 倍率, 输入/输出/缓存读取/缓存写入 in ¥ / 1M) = 目录单价(USD 账本) × 分组倍率
// at the site's 基础充值口径 (catalog rechargeRate = 1, i.e. ¥1 per USD 额度). We list the kept token models from /models,
// then read each model page's table: one row per group exactly as displayed. 1 + min(N, 40) subrequests (N ≈ whitelisted token models, 27 on 2026-11-28); each response is read only up to the part we parse.
import { row, keep, stripTags, money, getTextUntil } from './_util.js';

const BASE = 'https://openox.tech';
const RECHARGE = '基础充值口径：¥1 = 1 USD 额度（模型广场数据 rechargeRate=1；页面「充值成本」另有按实际到账折算选项）；导航站 API搜称最低充值 10 元。[模型广场](https://openox.tech/models)';
const LABEL = '[OpenOx](https://openox.tech/)';
// Subrequest budget: 50 per invocation on Free; 1 (/models) + at most MAX_PAGES model pages, leaving headroom (≤ 41 total).
const MAX_PAGES = 40;

export function listModels(html) {
  const out = []; const seen = new Set();
  const re = /\\"model_id\\":\\"([^\\"]+)\\"[\s\S]{0,600}?\\"billing_unit\\":\\"(\w+)\\"/g;
  let m;
  while ((m = re.exec(html))) { if (!seen.has(m[1])) { seen.add(m[1]); out.push({ id: m[1], unit: m[2] }); } }
  return out;
}

export function groupTable(html) {
  const i = html.indexOf('分组生效价格');
  if (i < 0) return null;
  const j = html.indexOf('</table>', i);
  const seg = html.slice(i, j < 0 ? i + 20000 : j);
  const body = seg.slice(seg.indexOf('<tbody'));
  const rows = [];
  for (const tr of body.split('</tr>')) {
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => stripTags(x[1]));
    if (cells.length < 5) continue;
    rows.push({ group: cells[0], mult: parseFloat(cells[1]), in: money(cells[2]), out: money(cells[3]), cr: money(cells[4]) });
  }
  return rows;
}

export default {
  id: 'openox', url: BASE + '/models',
  async run({ today }) {
    // CPU: /models is ~0.9 MB; the catalog row (initialCatalog) ends ~83% in, so stop reading at the </script> that closes it.
    const list = listModels(await getTextUntil(BASE + '/models', 'initialCatalog', '</script>'));
    if (!list.length) throw new Error('catalog not found in /models (page layout changed?)');
    const all = list.filter(m => m.unit === 'token' && keep(m.id));
    // cap instead of failing: models beyond the budget are reported in info.truncated (a growing catalog would show up there)
    const targets = all.slice(0, MAX_PAGES);
    const truncated = all.slice(MAX_PAGES).map(m => m.id);
    // each model page is ~60–70 KB but the 「分组生效价格」 table ends ~20 KB in: read only up to its </table>
    const pages = await Promise.all(targets.map(m => getTextUntil(`${BASE}/models/${encodeURIComponent(m.id)}`, '分组生效价格', '</table>').then(h => ({ m, h }), e => ({ m, e }))));
    const rows = []; let skipped = 0; const errors = [];
    for (const { m, h, e } of pages) {
      if (e) { skipped++; errors.push(`${m.id}: ${e.message}`); continue; }
      const t = groupTable(h);
      if (!t || !t.length) { skipped++; errors.push(`${m.id}: no 分组生效价格 table`); continue; }
      for (const g of t) {
        if (g.in == null && g.out == null) continue;
        rows.push(row('openox', RECHARGE, {
          sku: m.id, group: g.group, cond: `${g.group}（${g.mult}×）；标准档`, sym: '¥', vals: [g.in, g.out, g.cr], today,
          note: `页面显示 ¥ / 1M tokens（模型页「分组生效价格」= 目录单价 × 分组倍率 ${g.mult}×；基础充值口径 ¥1 = 1 USD 额度）`,
          label: LABEL, source: `[模型页](${BASE}/models/${m.id}) · [模型广场](${BASE}/models)`,
        }));
      }
    }
    return { rows, skipped, info: { catalog_models: list.length, fetched_pages: targets.length, truncated, errors: errors.slice(0, 5) } };
  },
};
