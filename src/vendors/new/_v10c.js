// v10 helpers for zenmux / ofox / teamorouter / apiyi / laozhang / aimlapi / tokenmix (own file; shared lib/* read-only).
import { makeRow, getJSON, getText, UA } from '../../lib/common.js';
import { whitelistFamily } from '../../lib/whitelist.js';

export { getJSON, getText, UA };
export const NOGROUP = '默认（站点无分组）';
/** cheap pre-filter: same family rule index.js applies again later */
// (a SKU can only be kept when it contains one of the 8 kept family words; one regex test skips whitelistFamily's 21 regex compiles)
const FAM = /claude|gpt|gemini|deepseek|glm|qwen|grok|kimi/i;
export const keep = sku => { if (!FAM.test(sku)) return false; try { return !!whitelistFamily(sku); } catch { return false; } };
/** makeRow + explicit 充值比例 (values[10]); meta.js has no entry for the new vendors */
export function row(id, recharge, o) {
  const r = makeRow(id, o);
  r.values[10] = recharge;
  return r;
}
export const num = v => (v === null || v === undefined || v === '' ? null : (Number.isFinite(+v) ? +v : null));
/** "200" (kTokens) -> "200K"; 1000 -> "1M" */
export const kfmt = k => (k >= 1000 && k % 1000 === 0 ? `${k / 1000}M` : `${+(+k).toFixed(3)}K`);
