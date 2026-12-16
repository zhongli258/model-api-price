// CodeRelay Hub (coderelayhub.com) — NOT the same site as CodeRelay (coderelay.cn); relationship unconfirmed.
// Static HTML price sheet. Billing is in yuan: the zh page (?ui=zh) shows ¥ / 1M (Input, Output, Cache write, Cache read);
// other languages show ≈$ at 1 USD ≈ ¥7.2. We use the ¥ page (the actual charge).
import { getText, row, keep, money, stripTags } from './_util.js';

const URL_ = 'https://coderelayhub.com/price-sheet?ui=zh';
const RECHARGE = '结账币种 CNY，页面称 1 USD ≈ ¥7.2（英文页折算）；官网文章称充值档 $1.39 起。[价格页](https://coderelayhub.com/price-sheet?ui=zh)';

export function parseSheet(html) {
  const out = [];
  for (const tr of html.split('</tr>')) {
    const id = /data-ch-copy="([^"]+)"/.exec(tr);
    if (!id) continue;
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => stripTags(x[1]));
    const nums = tds.filter(c => /^[¥$]/.test(c)).map(money);
    if (nums.length < 4) continue;
    out.push({ sku: id[1], name: tds[0], in: nums[0], out: nums[1], cw: nums[2], cr: nums[3], sym: /¥/.test(tds.find(c => /^[¥$]/.test(c))) ? '¥' : '$' });
  }
  return out;
}

export default {
  id: 'coderelayhub', url: URL_,
  async run({ today }) {
    const html = await getText(URL_);
    const t = parseSheet(html);
    if (!t.length) throw new Error('price sheet table not found');
    const rev = /(?:最近一次改价|最后修订|last (?:revised|price change|updated))[^0-9]{0,20}(\d{4}-\d{2}-\d{2})/i.exec(stripTags(html.slice(-6000)));
    const rows = []; let filtered = 0;
    for (const r of t) {
      if (!keep(r.sku)) { filtered++; continue; }
      rows.push(row('coderelayhub', RECHARGE, {
        sku: r.sku, group: '按量计费（Pay-as-you-go）', cond: '标准档；余额按量（月套餐另计，额度按 plan rate ×2.1 扣）', sym: r.sym, vals: [r.in, r.out, r.cr], today,
        note: `页面显示 ${r.sym} / 1M tokens（中文价格页，计费币种 CNY）${rev ? `；价格表修订于 ${rev[1]}` : ''}；CodeRelay Hub 与 CodeRelay（coderelay.cn）为不同站点`,
        label: '[CodeRelay Hub](https://coderelayhub.com/)', source: `[价格页](${URL_})`,
      }));
    }
    return { rows, skipped: 0, info: { sheet_rows: t.length, filtered_non_whitelist: filtered, sheet_revised: rev ? rev[1] : null } };
  },
};
