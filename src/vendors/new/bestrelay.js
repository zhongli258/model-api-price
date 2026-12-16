// BestRelay (bestapirelay.com): static server-rendered rate card, no JSON. Each row: <code class="bs-model-id">id</code> then
// <td class="bs-num"> × 4 = input / output / cache write ("Stored into cache") / cache read ("Served from cache"), per 1M tokens.
// The English page shows $ converted at ¥7.2 = $1 (accounts are billed in yuan); the zh page shows the ¥ figures, which we add to the note.
// One row per model (no groups). 2 subrequests.
import { getText, row, keep, money } from './_util.js';

const EN = 'https://bestapirelay.com/i/en/rate-card';
const ZH = 'https://bestapirelay.com/i/zh/rate-card';
const LABEL = '[BestRelay](https://bestapirelay.com/)';
const SOURCE = `[价格页](${EN}) · [中文价格页 ¥](${ZH})`;
const RECHARGE = '未找到公开比例';

export function parseCard(html) {
  const out = new Map();
  const re = /<code class="bs-model-id">([^<]+)<\/code>([\s\S]*?)<\/tr>/g;
  let m;
  while ((m = re.exec(html))) {
    const n = [...m[2].matchAll(/<td class="bs-num">([^<]*)<\/td>/g)].map(x => x[1].trim());
    if (n.length < 4) continue;
    out.set(m[1].trim(), { in: money(n[0]), out: money(n[1]), cw: money(n[2]), cr: money(n[3]), raw: n });
  }
  return out;
}

export default {
  id: 'bestrelay', url: EN,
  async run({ today }) {
    const [en, zh] = await Promise.all([getText(EN), getText(ZH).catch(() => '')]);
    const card = parseCard(en);
    if (!card.size) throw new Error('rate card rows not found (layout changed?)');
    const rate = (/converted at ¥\s*([0-9.]+) to \$1/.exec(en) || [])[1] || '7.2';
    const cny = zh ? parseCard(zh) : new Map();
    const rows = []; let skipped = 0, filtered = 0;
    for (const [id, p] of card) {
      if (!keep(id)) { filtered++; continue; }
      if (p.in == null && p.out == null) { skipped++; continue; }
      const z = cny.get(id);
      const zs = z ? `；中文页 ¥ 原价：输入 ${z.raw[0]} / 输出 ${z.raw[1]} / 缓存写 ${z.raw[2]} / 缓存读 ${z.raw[3]}` : '';
      rows.push(row('bestrelay', RECHARGE, {
        sku: id, group: '默认（无分组）', cond: p.cw ? `标准档；缓存写入 $${p.cw}/1M` : '标准档', sym: '$', vals: [p.in, p.out, p.cr], today,
        note: `英文价格页显示 $ / 1M tokens（站方按 ¥${rate} = $1 由人民币价换算展示，账户实际以人民币计费）${zs}`,
        label: LABEL, source: SOURCE,
      }));
    }
    return { rows, skipped, info: { models_on_card: card.size, filtered_non_whitelist: filtered, cny_page: cny.size, rate } };
  },
};
