// New-API billing_expr evaluator (port of recompute.py's parser, with lazy ternaries and tier tracking).
// Supports: numbers, strings, p/c/cr/cc/... variables, len, + - * / comparisons && || !, ?:, tier(), param(), hour(tz), weekday(tz).
// Anything else (fixed(), u(), has(), split(), ??, ...) => Unsupported (per-call / non-token pricing): the model is skipped.
export class Unsupported extends Error {}

const TOK = /\s*(?:(\d+\.\d*|\.\d+|\d+)|("(?:[^"\\]|\\.)*")|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|&&|\|\||[-+*/()?:<>,!]))/y;
function tokenize(s) {
  const out = []; let i = 0; s = s.trim();
  while (i < s.length) {
    TOK.lastIndex = i;
    const m = TOK.exec(s);
    if (!m || TOK.lastIndex === i) { if (!s.slice(i).trim()) break; throw new Unsupported('cannot tokenize at: ' + s.slice(i, i + 20)); }
    i = TOK.lastIndex;
    if (m[1] !== undefined) out.push(['num', parseFloat(m[1])]);
    else if (m[2] !== undefined) out.push(['str', JSON.parse(m[2])]);
    else if (m[3] !== undefined) out.push(['id', m[3]]);
    else out.push(['op', m[4]]);
  }
  out.push(['eof', null]);
  return out;
}
const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };
const FUNCS = new Set(['tier', 'param', 'hour', 'weekday']);

export function parse(src) {
  src = String(src).replace(/^v1:/, ''); // orbiorbi fork prefixes billing_expr with a version tag
  const t = tokenize(src); let i = 0;
  const peek = () => t[i], next = () => t[i++];
  const isOp = (tok, op) => tok[0] === 'op' && tok[1] === op;
  const expect = op => { const k = next(); if (!isOp(k, op)) throw new Unsupported(`expected ${op}`); };
  function ternary() {
    const cond = binary(1);
    if (isOp(peek(), '?')) { next(); const a = ternary(); expect(':'); const b = ternary(); return { k: '?', cond, a, b }; }
    return cond;
  }
  function binary(minp) {
    let left = unary();
    for (;;) {
      const tok = peek();
      if (tok[0] !== 'op' || !(tok[1] in PREC) || PREC[tok[1]] < minp) return left;
      const op = next()[1];
      left = { k: 'bin', op, l: left, r: binary(PREC[op] + 1) };
    }
  }
  function unary() {
    if (isOp(peek(), '-')) { next(); return { k: 'neg', x: unary() }; }
    if (isOp(peek(), '!')) { next(); return { k: 'not', x: unary() }; }
    return primary();
  }
  function primary() {
    const [kind, val] = next();
    if (kind === 'num' || kind === 'str') return { k: 'lit', v: val };
    if (kind === 'op' && val === '(') { const v = ternary(); expect(')'); return v; }
    if (kind === 'id') {
      if (isOp(peek(), '(')) {
        next(); const args = [];
        if (!isOp(peek(), ')')) { args.push(ternary()); while (isOp(peek(), ',')) { next(); args.push(ternary()); } }
        expect(')');
        if (!FUNCS.has(val)) throw new Unsupported('non-token function ' + val + '()');
        return { k: 'call', f: val, args };
      }
      return { k: 'var', n: val };
    }
    throw new Unsupported(`unexpected token ${kind} ${val}`);
  }
  const ast = ternary();
  if (peek()[0] !== 'eof') throw new Unsupported('trailing tokens');
  return ast;
}

// env: {vars:{p,c,cr,...,len}, hourSH, weekdaySH, tiers:[]}
export function evaluate(n, env) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'var': if (n.n in env.vars) return env.vars[n.n]; throw new Unsupported('unknown variable ' + n.n);
    case 'neg': return -evaluate(n.x, env);
    case 'not': return !evaluate(n.x, env);
    case '?': return evaluate(n.cond, env) ? evaluate(n.a, env) : evaluate(n.b, env);
    case 'bin': {
      if (n.op === '&&') return Boolean(evaluate(n.l, env)) && Boolean(evaluate(n.r, env));
      if (n.op === '||') return Boolean(evaluate(n.l, env)) || Boolean(evaluate(n.r, env));
      const a = evaluate(n.l, env), b = evaluate(n.r, env);
      switch (n.op) {
        case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '<=': return a <= b;
        case '>': return a > b; case '>=': return a >= b; case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b;
      }
      throw new Unsupported('op ' + n.op);
    }
    case 'call': {
      const args = n.args.map(a => evaluate(a, env));
      if (n.f === 'tier') { env.tiers.push(args[0]); return args[1]; }
      if (n.f === 'param') return '';
      const utc = String(args[0] || '').toUpperCase() === 'UTC';
      if (n.f === 'hour') return utc ? (env.hourSH + 16) % 24 : env.hourSH;
      if (n.f === 'weekday') return utc && env.hourSH < 8 ? (env.weekdaySH + 6) % 7 : env.weekdaySH;
    }
  }
  throw new Unsupported('bad node');
}

const VARS = ['p', 'c', 'cr', 'cc', 'cc1h', 'cc12h', 'cc5m', 'cc30m', 'img', 'img_o', 'ai', 'image_count'];

function coeffs(ast, len, hourSH, weekdaySH) {
  const res = []; let label = null;
  for (const v of [null, 'p', 'c', 'cr']) {
    const vars = Object.fromEntries(VARS.map(k => [k, 0])); vars.len = len;
    if (v) vars[v] = 1;
    const env = { vars, hourSH, weekdaySH, tiers: [] };
    const x = Number(evaluate(ast, env));
    if (!Number.isFinite(x)) throw new Unsupported('non-finite');
    res.push(x);
    if (env.tiers.length) label = env.tiers[env.tiers.length - 1];
  }
  if (Math.abs(res[0]) > 1e-12) throw new Unsupported('expression has a fixed component');
  return { p: res[1], c: res[2], cr: res[3], label };
}

function hourRanges(hours) {
  const hs = [...hours].sort((a, b) => a - b), out = [];
  for (let i = 0; i < hs.length;) {
    let j = i; while (j + 1 < hs.length && hs[j + 1] === hs[j] + 1) j++;
    out.push(`${String(hs[i]).padStart(2, '0')}–${String((hs[j] + 1) % 24).padStart(2, '0')}`); i = j + 1;
  }
  return out.join('、');
}

/**
 * Distinct price tiers of a billing expression: [{label, p, c, cr}] where p/c/cr are $ per 1M (quota) coefficients.
 */
export function exprTiers(src) {
  const ast = parse(src);
  const ths = [...src.matchAll(/len\s*(<=|<|>=|>)\s*(\d+)/g)].map(m => Number(m[2]));
  const T = [...new Set(ths)].sort((a, b) => a - b);
  const regions = [];
  if (!T.length) regions.push({ len: 1000, label: null });
  else {
    regions.push({ len: Math.min(1000, Math.floor(T[0] / 2)), label: `≤${T[0] / 1000}K` });
    for (let k = 0; k < T.length; k++) {
      const hi = T[k + 1];
      regions.push({ len: hi ? Math.floor((T[k] + hi) / 2) : T[k] * 2 + 1, label: hi ? `${T[k] / 1000}K–${hi / 1000}K` : `>${T[k] / 1000}K` });
    }
  }
  const timed = /\b(hour|weekday)\s*\(/.test(src);
  const slots = [];
  if (timed) for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) slots.push([w, h]); else slots.push([3, 12]);
  // results[region] -> Map(key -> {res, slots[]})
  const out = [];
  for (const r of regions) {
    const byKey = new Map();
    for (const [w, h] of slots) {
      const x = coeffs(ast, r.len, h, w);
      const key = [x.p, x.c, x.cr].map(v => v.toPrecision(10)).join('|') + '|' + x.label;
      if (!byKey.has(key)) byKey.set(key, { x, slots: [] });
      byKey.get(key).slots.push([w, h]);
    }
    const groups = [...byKey.values()].sort((a, b) => b.slots.length - a.slots.length);
    const labels = new Set(groups.map(g => g.x.label));
    groups.forEach((g, idx) => {
      const x = g.x; let tl = '';
      if (groups.length > 1) {
        let name = labels.size === groups.length && x.label && !/^(base|standard)$/i.test(x.label) ? x.label : '';
        if (!name) name = x.p > Math.min(...groups.map(q => q.x.p)) ? '高峰' : '闲时';
        if (idx === 0) tl = `${name}（其余时段）`;
        else {
          const days = new Set(g.slots.map(s => s[0])), hours = new Set(g.slots.map(s => s[1]));
          const dayTxt = days.size === 7 ? '' : ([...days].every(d => d >= 1 && d <= 5) ? '工作日 ' : ([...days].every(d => d === 0 || d === 6) ? '周末 ' : '部分日期 '));
          tl = `${name}（北京时间 ${dayTxt}${hours.size === 24 ? '全天' : hourRanges(hours)}）`;
        }
      }
      out.push({ label: [r.label, tl].filter(Boolean).join('；') || '标准档', p: x.p, c: x.c, cr: x.cr, timed: groups.length > 1 });
    });
  }
  // merge adjacent len regions with identical prices (and no time split)
  const merged = [];
  for (const t of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.p === t.p && prev.c === t.c && prev.cr === t.cr && !t.timed && !prev.timed) {
      prev.label = prev.label.startsWith('≤') && t.label.startsWith('>') && merged.length === 1 ? '标准档' : prev.label; continue;
    }
    merged.push({ ...t });
  }
  if (merged.length === 1 && !merged[0].timed) merged[0].label = '标准档';
  return merged;
}
