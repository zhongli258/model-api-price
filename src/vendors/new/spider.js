// 2026-12-02 (user-submitted) spiderai spiderai.fun — custom site (zh-CN by default at /, English at /en/), Sub2API backend with the
// model plaza disabled. The 模型价格 page (/pricing) is rendered from a JSON object embedded in the hashed app bundle:
// `const PX_DATA={…};` in /assets/app.<hash>.js (found via /pricing). Page rule ("USD billing", PX_DATA.usd present):
//   group price = base × the group's USD multiplier (usd.rates[id], else group.rate); base = official USD price, or for Chinese
//   vendors the CNY list number (channelBaseCny) — the page still writes "$" (「分组价格 = 底价 × 分组倍率，按美元扣费」).
//   Page shows $ only (no ¥ view). This module ports the page's own functions (modelsFor / expand / groupPrice / cards) for
//   the zh locale; rows = every active group card × every model the page lists for it × context tier / DeepSeek period.
// DeepSeek: the page's model ID is `deepseek-flash` (version DeepSeek-V4-1-Flash-1017 in 官方 API / 云厂商版); the row SKU uses
// that version (deepseek-v4-1-flash-1017[-economy]) so the whitelist recognises it — page ID kept in the note.
import { getText, getTextUntil, keep, row } from './_util.js';

const BASE = 'https://spiderai.fun';
const LABEL = '[spiderai](https://spiderai.fun/)';
const SOURCE = '[模型价格](https://spiderai.fun/pricing) · [页面数据（app.js PX_DATA）](https://spiderai.fun/pricing)';
const RECHARGE = '1 额度 = $1（页面按美元显示与扣费；支付宝 / Stripe 充值）';

export async function loadPX() {
  const html = await getText(BASE + '/pricing');
  const m = /\/assets\/app\.[0-9a-f]+\.js/.exec(html);
  if (!m) throw new Error('app bundle not found on /pricing');
  // PX_DATA sits near the start of the ~1.7 MB bundle: stop reading right after it (CPU: decode ~120 KB instead of 1.7 MB)
  const js = await getTextUntil(BASE + m[0], 'const PX_DATA=', ';\nconst ');
  const a = js.indexOf('const PX_DATA=');
  if (a < 0) throw new Error('PX_DATA not found in ' + m[0]);
  const s = a + 'const PX_DATA='.length;
  const e = js.indexOf(';\nconst ', s);
  if (e < 0) throw new Error('PX_DATA end not found');
  return JSON.parse(js.slice(s, e));
}

const usdOf = (m, col) => ({ input: m.inputUsd, output: m.outputUsd, cacheCreate: m.cacheCreateUsd, cacheRead: m.cacheReadUsd })[col];
// page: groupPrice() in USD mode
function groupPrice(m, col, rate) {
  const b = m.channelBaseCny ? m.channelBaseCny[col] : undefined;
  if (b === null) return null;
  const base = b !== undefined ? b : usdOf(m, col);
  return base === undefined || base === null ? null : Number((base * rate).toPrecision(12));
}
// page display: usdStr() (2 decimals when cent-exact, else up to 8 significant digits)
const disp = v => { if (v == null || !Number.isFinite(v)) return null; const r = Number(v.toPrecision(10)); return Math.abs(r * 100 - Math.round(r * 100)) < 1e-7 ? Number(r.toFixed(2)) : Number(r.toPrecision(8)); };

export function spiderGroups(D) {
  const U = D.usd || {};
  return D.groups.filter(g => g.status !== 'inactive').map(g => {
    const t = ((U.groupText || {})[String(g.id)] || {}).zh || {};
    const r = (U.rates || {})[String(g.id)];
    return { id: g.id, platform: g.platform, rate: r ?? g.rate, oname: g.original_name ?? g.name.zh, name: t.name || g.name.zh, statusId: (U.ourGroupId || {})[String(g.id)] };
  });
}

export function spiderRows(D, today) {
  const U = D.usd;
  if (!U) throw new Error('PX_DATA.usd missing — page no longer in USD mode');
  const hide = new Set(U.hide || []);
  const fix = m => { const f = U.fixes && U.fixes[m.name]; if (f) Object.assign(m, JSON.parse(JSON.stringify(f))); return m; };
  for (const p of D.catalog) for (const k of ['groupModels', 'models']) (p[k] || []).forEach(fix);
  [D.haiku55, D.fable52, D.dsEconomy, D.dsPeak, D.dsOffPeak].forEach(m => m && m.name && fix(m));
  const T = D.i18n.zh;
  const CTX_KEY = { grok: 'grokContexts', qwen: 'qwenContexts', minimax: 'minimaxContexts' };
  const isImageGroup = n => n.includes('生图'), isEnterprise = n => n.includes('企业');
  const isMajor = n => /大厂直供|major provider access/i.test(n), isCloud = n => /云厂商/.test(n) || isMajor(n);
  const isClaudeMax = n => /claude\s*(?:max|官渠)/i.test(n);
  function modelsFor(p, g) { // page modelsFor(), USD mode
    let a = p.groupModels || p.models; const n = g.oname;
    if (isImageGroup(n)) return [];
    a = a.filter(m => !hide.has(m.name));
    if (p.id === 'gemini' && n.includes('官方')) { const ex = ['gemini-3-pro', 'gemini-3-pro-preview', 'gemini-3-flash', 'gemini-3-flash-preview']; a = a.filter(m => !ex.includes(m.name)); }
    if (p.id === 'claude' && /claude\s*plus/i.test(n)) a = a.filter(m => m.name !== 'claude-haiku-4-5');
    if (p.id === 'claude' && !/claude\s*max/i.test(n)) { const plus = /claude\s*plus/i.test(n); a = a.filter(m => m.name !== 'claude-sonnet-5' || plus); }
    if (p.id === 'claude' && !isClaudeMax(n)) a = a.filter(m => m.name !== 'claude-fable-5-1' && m.name !== 'claude-fable-5');
    if (!isEnterprise(n)) a = a.filter(m => !m.enterpriseOnly);
    if (p.id === 'zhipu') { const G = D.groups.find(x => x.id === g.id), dm = G && G.display_models; if (dm && dm.length && !dm.includes('glm-5.4')) a = a.filter(m => m.name !== 'glm-5.4'); }
    if (p.id === 'deepseek') {
      if (!/官方|official/i.test(n) && !isCloud(n)) a = a.filter(m => m.name !== 'deepseek-flash');
      if (/官方直连/.test(n) || isMajor(n)) a = a.filter(m => m.name !== 'deepseek-v4-flash').map(m => m.name === 'deepseek-flash' ? { ...m, version: 'DeepSeek-V4-1-Flash-1017' } : m);
      if (isMajor(n)) a = a.filter(m => m.name !== 'deepseek-v4-flash').map(m => m.name === 'deepseek-v4-pro' ? { ...m, ...D.dsPeak, periodPrices: undefined } : m).flatMap(m => m.name === 'deepseek-flash' ? [m, D.dsEconomy] : [m]);
    }
    if (p.id === 'claude' && isClaudeMax(n)) { const anchor = a.some(m => m.name === 'claude-sonnet-5-5') ? 'claude-sonnet-5-5' : 'claude-opus-5-5', k = a.findIndex(m => m.name === anchor) + 1; a = [...a.slice(0, k), D.haiku55, ...a.slice(k)]; }
    if (p.id === 'claude' && D.fable52 && isClaudeMax(n)) { const k = a.findIndex(m => m.name === 'claude-opus-5-5') + 1; a = [...a.slice(0, k), D.fable52, ...a.slice(k)]; }
    return a.filter(Boolean);
  }
  const expand = m => {
    if (m.contextPrices && m.contextPrices.length) return m.contextPrices.map(({ id, ...r }) => ({ ctx: id, m: { ...m, ...r } }));
    if (m.periodPrices && m.periodPrices.length) return m.periodPrices.map(({ id, ...r }) => ({ period: id, m: { ...m, ...r } }));
    return [{ m }];
  };
  const groups = spiderGroups(D);
  const rows = []; let skipped = 0;
  for (const p of D.catalog) {
    for (const g of groups.filter(x => x.platform === p.platform)) {
      for (const m0 of modelsFor(p, g)) {
        // SKU: the page's model ID, except DeepSeek's `deepseek-flash` → its version (see header)
        let sku = m0.name, idNote = '';
        if (p.id === 'deepseek' && /^deepseek-flash/.test(m0.name) && m0.version) {
          sku = m0.version.toLowerCase() + (m0.name.endsWith('-economy') ? '-economy' : '');
          idNote = `；页面模型 ID ${m0.name}（版本 ${m0.version}）`;
        }
        if (!keep(sku)) { skipped++; continue; }
        const xs = expand(m0);
        for (const { ctx, period, m } of xs) {
          let tier = '标准档';
          if (ctx) tier = (m0.contextTierLabels && m0.contextTierLabels[ctx]) || ((T[CTX_KEY[p.id] || 'contexts'] || {})[ctx]) || ctx;
          if (period) tier = (T.periods || {})[period] || period;
          tier = String(tier).replace(/\s+/g, '');
          const v = ['input', 'output', 'cacheRead'].map(c => disp(groupPrice(m, c, g.rate)));
          if (v[0] == null && v[1] == null) { skipped++; continue; }
          rows.push(row('spider', RECHARGE, {
            sku, group: g.name, cond: `${g.name}（${g.rate}×）；${tier}`, sym: '$', vals: v, today,
            note: `页面显示 $ / 1M tokens（无 ¥ 视图）；分组价格 = 底价 × 分组倍率 ${g.rate}x（底价：${m.channelBaseCny ? '国产模型按人民币标价数字' : '官方美元价'}）${idNote}`,
            label: LABEL, source: SOURCE,
          }));
        }
      }
    }
  }
  return { rows, skipped };
}

export default {
  id: 'spider',
  url: BASE + '/pricing',
  async run({ today }) {
    const D = await loadPX();
    const r = spiderRows(D, today);
    return { ...r, info: { captured: D.captured, fx: D.usd && D.usd.fx } };
  },
};
