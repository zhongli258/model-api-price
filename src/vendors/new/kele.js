// 可乐AI (kele520.com): New-API with tiered billing_expr. Page shows $ / 1M (quota_display_type=USD, no ¥ toggle) = tier price × 分组倍率.
// The shared expr evaluator does not tokenize `param("service_tier") in [...]`; param() is '' on the default request, so the
// membership test is false — rewrite it to a false comparison so the default (standard) branch is evaluated, as the page's 标准 tier.
import { newapiX } from './_util.js';
import { exprTiers } from '../../lib/expr.js';
const fixExpr = e => e.replace(/param\("[^"]*"\)\s+in\s+\[[^\]]*\]/g, '(1 == 0)');

// CPU: the shared evaluator walks 7×24 time slots × 4 probes for every peak/off-peak expr (~2 ms each). kele's timed exprs are
// all `(<time cond>) ? tier("A", X) : tier("B", Y)` with the same condition and different coefficients, so evaluate the time
// split once per (cond, A, B) on a canonical expr (branch marked by p = 2 / 1) and the two coefficient sets as plain exprs.
// Same labels and values as exprTiers on the original (checked over the whole kele cache); anything else → shared path.
const TIMED = /^\((.*)\)\s*\?\s*tier\("([^"]+)",\s*([^()"]*)\)\s*:\s*tier\("([^"]+)",\s*([^()"]*)\)$/s;
const splitMemo = new Map();
function fastTiers(m) {
  const src = m.billing_expr;
  if (!src || /\blen\b/.test(src) || !/\b(hour|weekday)\s*\(/.test(src)) return undefined;
  const x = TIMED.exec(src.trim());
  if (!x || x[2] === x[4] || /\b(hour|weekday|param)\s*\(/.test(x[3] + x[5])) return undefined;
  const key = x[1] + '\u0000' + x[2] + '\u0000' + x[4];
  let split = splitMemo.get(key);
  if (!split) { split = exprTiers(`(${x[1]}) ? tier("${x[2]}", p * 2 + c * 2 + cr * 2) : tier("${x[4]}", p * 1 + c * 1 + cr * 1)`); splitMemo.set(key, split); }
  const A = exprTiers(`tier("${x[2]}", ${x[3]})`)[0], B = exprTiers(`tier("${x[4]}", ${x[5]})`)[0];
  if (A.p === B.p && A.c === B.c && A.cr === B.cr) return undefined; // original would collapse to one tier
  return split.map(t => { const b = t.p === 2 ? A : B; return { label: t.label, in: b.p, out: b.c, cr: b.cr ? b.cr : null }; });
}
// v15 (2026-11-28): the page's 分档价格表 also lists the service_tier=flex tiers (flex / flex_0 / flex_272000), and with 所有分组 the
// card headline is the cheapest group × cheapest tier — for GPT/Gemini models that is the flex tier (e.g. gpt-5.5 flex_0 $0.2 vs
// standard_0 $0.4). Emit the flex tiers as extra rows (条件 "flex（service_tier=flex）"); priority/fast (dearer) stay omitted.
const FLEX = /param\("service_tier"\)\s*==\s*"flex"/g;
function withFlex(m) {
  const src = m.billing_expr;
  const std = fastTiers(m) || exprTiers(src).map(t => ({ label: t.label, in: t.p, out: t.c, cr: t.cr ? t.cr : null }));
  if (!FLEX.test(src)) return std;
  FLEX.lastIndex = 0;
  const flex = exprTiers(src.replace(FLEX, '(1 == 1)')).map(t => ({
    label: t.label === '标准档' ? 'flex（service_tier=flex）' : `flex（service_tier=flex）；${t.label}`, in: t.p, out: t.c, cr: t.cr ? t.cr : null }));
  const same = flex.length === std.length && flex.every((f, i) => f.in === std[i].in && f.out === std[i].out);
  return same ? std : std.concat(flex);
}
export default newapiX({
  id: 'kele', base: 'https://kele520.com', sym: '$',
  label: '[可乐AI](https://kele520.com/)',
  source: '[官网价格页](https://kele520.com/pricing) · [公开 API](https://kele520.com/api/pricing)',
  recharge: '未找到公开比例',
  rule: '页面显示 $ / 1M（quota_display_type=USD，无 ¥ 切换）；价格 = 档位价 × 分组倍率（所有分组时卡片显示最低可用分组价 × 最低档；flex 档单列，priority/fast 档未列）',
  fixExpr, fastTiers: withFlex,
});
