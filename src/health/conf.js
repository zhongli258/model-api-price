// v19 availability (可用率 · 首字 · 吞吐) — configuration shared by the health pipeline.
// Join key (also computed by the page, site/index.html hkey()): vendor|sku|gkey, where gkey = first segment of 条件/档位 (values[4])
// before 「；」/「; 」, minus a trailing 「（0.28×）」 and 「 分组」. Fallbacks the page tries: vendor|*|gkey (group-level sources),
// vendor|sku|* (model-wide value).
export function gkey(cond) {
  let g = String(cond || '').split(/；|; /)[0].trim();
  g = g.replace(/（[0-9.]+×）$/, '').replace(/ 分组$/, '');
  return g;
}

// New-API sites whose anonymous /api/perf-metrics?model=&hours= returns per-group success/ttft/tps (QuantumNous/new-api ≥ rc.3).
export const NEWAPI = {
  kele: 'https://kele520.com', susu: 'https://susu.wiki', apiyi: 'https://api.apiyi.com', kuaipao: 'https://kuaipao.pro',
  coderelay: 'https://cdn.coderelay.cn', yomi: 'https://yomiapi.com', newcodex: 'https://cdn.newcodex.cn', t91: 'https://api.91token.com',
  polo: 'https://poloai.top', zerocat: 'https://zero.cat', kabuai: 'https://api.kabuai.cn',
  chongche: 'https://chongcheapi.com', // 2026-12-02 user-submitted 崇澈
  ejj: 'https://ejj.cc.cd', // 2026-12-02 linux.do daily (centos: WAF blocks Worker fetches, not added)
  routek: 'https://routek.ai', // 2026-12-03 linux.do daily (dddai removed 2026-12-04: not public)
  velamost: 'https://velamost.com', // 2026-12-04 linux.do daily
  nikoapi: 'https://nikoapi.xyz', // 2026-12-04 user-submitted
  easyapi: 'https://token.easyapi.com', // v19c: New-API fork, perf endpoint at /perf-metrics (no /api prefix), model-wide block named "overall"
  // 2026-12-13 veridrop batch 1 (public perf-metrics verified)
  modelsell: 'https://modelsell.com',
  ccode: 'https://api.ccode.vip',
  tokunex: 'https://tokunexai.com',
  vxapi: 'https://la-api.vxvxvx.top',
  dragonapi: 'https://newapi.dragon3api.com',
  apifoo: 'https://api.foo',
  api88: 'https://88api.ai',
  gwlink: 'https://gwlink.cc',
  aruhub: 'https://aruhub.com',
  moeapi: 'https://moeapi.cloud',
  kapibala: 'https://kapibala.asia',
  hajimi: 'https://api.hajimi.men',
  moyuu: 'https://moyuu.cc',
  yuanqiaoyun: 'https://yuanqiaoyun.com',
  cheapai: 'https://cheapai.info',
  wcai: 'https://ai.wcapis.com',
  shushutoken: 'https://shushutoken.com',
  yjapi: 'https://token.youngj.icu',
  metarouters: 'https://api.metarouters.org',
  weeklyday: 'https://www.weekly-day.top',
  yunzhuhub: 'https://www.yunzhuhub.com',
  dragapi: 'https://dragtokens.com',
  ssnai: 'https://ssnaiyun.com',
  ccapi: 'https://cc.yzzt.top',
  topapi: 'https://topapi.io',
  xxapi: 'https://xxapi.ai',
  passion8: 'https://passion8.cc',
  tiboapi: 'https://tibo-api.com',
  ideastead: 'https://ideastead.com',
  // 2026-12-13 veridrop batch 2 (public perf-metrics verified)
  code9527: 'https://9527code.com',
  wukong: 'https://api.wukong.support',
  yuboar: 'https://api.yuboar.com',
  apipaths: 'https://apipaths.com',
  zzshu: 'https://www.zzshu.cc',
  // 2026-12-14 top100 batch (public perf-metrics verified)
  chenmoai: 'https://api.chenmoai.com',
  jiuzhan: 'https://api.jiuzhan.top',
  liangxinapi: 'https://liangxinapi.top',
  taleapi: 'https://api.taleapi.asia',
  taicu: 'https://taicu.vip',
  blanka: 'https://api.blanka.cc',
  juziai: 'https://ai.juziai.cc',
  jiushi: 'https://api.jiushi.xin',
  akiyo: 'https://hk-newapi.akiyo.fun',
  moxin: 'https://www.moxin.plus',
  novai: 'https://2api.novai.su',
  lapih: 'https://lapih.xyz',
  routeeasy: 'https://api.routeeasy.ai',
  akane: 'https://api.akane.win',
  cofinapi: 'https://api.cofinapi.top',
  tuturu: 'https://api.tuturu.dev',
  xwtb: 'https://api.xwtb.world',
  cocoapi: 'https://api.cocoapi.top',
  tokennova: 'https://tokennova.cc',
  myapiai: 'https://myapi-ai.com',
  yanapi: 'https://yanapi.vip',
  aisonnet: 'https://newapi.aisonnet.org',
  llqllq: 'https://api.llqllq.com',
  keeps: 'https://tb.keeps.cc',
  ciyuanshen: 'https://api.ciyuanshen.top',
  xingpan: 'https://xingpan.site',
  hhapixyz: 'https://hhapi.xyz',
  ggwk1: 'https://www.ggwk1.online',
  chimeapi: 'https://api.chimeapi.com',
  qsjyai: 'https://api.qsjyai.top',
  chatnewai: 'https://openai.chatnewai.com',
  gaoruoheng: 'https://gaoruoheng.top',
  qingyuntop: 'https://top.qingyuntop.ai',
  v7777777api: 'https://www.7777777api.com',
  botcf: 'https://botcf.com',
  qiyiguo: 'https://api.qiyiguo.uk',
  nbility: 'https://api.nbility.ai',
  ekan8: 'https://api.ekan8.com',
  ezkielyna: 'https://api.ezkielyna.store',
  biezou: 'https://biezou.com',
  zzzrouter: 'https://api.zzzrouter.com',
  zhongygod: 'https://ai.zhongygod.com',
  oairoute: 'https://api.oairoute.com',
  bbww: 'https://api.bbww.top',
  uiuihao: 'https://api.uiuihao.com',
  t8api: 'https://t8api.com',
  foxrouter: 'https://foxrouter.org',
  v4sapi: 'https://4sapi.com',
  rootflowai: 'https://api.rootflowai.com',
  xiaoyaoxx: 'https://api.xiaoyaoxx.cn',
  du4s: 'https://dafeiyu.du4s.com',
  ailyyzdk: 'https://newapi.ailyyzdk.xyz',
  aiapi: 'https://aiapi.market',
  kpzhu: 'https://kpzhu.com',
  openainext: 'https://api.openai-next.com',
  xycai: 'https://xycai.us',
  getezo: 'https://getezo.com',
  linsu: 'https://linsu.ai',
  itmessenger: 'https://ai.itmessenger.store',
  aimoniker: 'https://aimoniker.top',
  koalaapi: 'https://koalaapi.com',
  gemai: 'https://pro.gemai.cc',
  lsapi: 'https://lsapi.cloud',
  lconai: 'https://n.lconai.com',
  byesu: 'https://byesu.com',
  // 2026-12-16 full-pool batch (public perf-metrics verified; capped at +48, rest price-only)
  banban: 'https://api.banban.help',
  fusanchuan: 'https://ai.fusanchuan.com',
  zyyun: 'https://ai.zyyun.xyz',
  my110: 'https://gpt.my110.vip',
  v9527code: 'https://9527code.fun',
  wolfai: 'https://wolfai.top',
  ciciapi: 'https://www.ciciapi.com',
  bearlab: 'https://bearlab.space',
  deeprouter: 'https://deeprouter.top',
  xiaojingai: 'https://open.xiaojingai.com',
  ddtnew: 'https://ddtnew.com',
  yinziapi: 'https://api.yinziapi.top',
  v4sapi2: 'https://4sapi.org',
  v147ai: 'https://api.147ai.cn',
  nexoapi: 'https://nexoapi.work',
  kdysite: 'https://ai.kdysite.cloud',
  mxyhi: 'https://airouter.mxyhi.com',
  mzhcloud: 'https://www.mzhcloud.com',
  openailabs: 'https://api.openai-labs.com',
  v12ai: 'https://new.12ai.org',
  apiddd: 'https://apiddd.com',
  kittyrouter: 'https://www.kittyrouter.com',
  codebloom: 'https://codebloom.club',
  gotok: 'https://gotok.ai',
  v8stoken: 'https://8stoken.com',
  tikbit: 'https://tikbit.ai',
  pqh: 'https://pqh.ai',
  kr777: 'https://b.kr777.top',
  linksapi: 'https://linksapi.cn',
  momoapi: 'https://momoapi.xin',
  kksj: 'https://cnapi.kksj.org',
  liangrekui: 'https://api.liangrekui.com',
  bianxieai: 'https://api.bianxieai.com',
  nekoapi: 'https://api.nekoapi.com',
  maoapi: 'https://maoapi.org',
  autorouter: 'https://autorouter.net',
  zhaocaimaoai: 'https://api.zhaocaimaoai.top',
  v988665: 'https://988665.xyz',
  shihui: 'https://shihui.fun',
  qiuqiutoken: 'https://qiuqiutoken.com',
  sudobug: 'https://sudobug.top',
  woofapi: 'https://woofapi.com',
  yuandianapi: 'https://yuandianapi.com',
  mnapi: 'https://www.mnapi.com',
  cc: 'https://zzone.cc.cd',
  avemujica: 'https://api.avemujica.moe',
  oarel: 'https://oarel.com',
  l: 'https://0l0.l.cd',
};
// v19c: perf path per site (default /api/perf-metrics)
export const PERF_PATH = { easyapi: '/perf-metrics' };
// vendors whose rows carry no relay group (model-wide value is exact, not dimmed on the page)
export const NOGROUP = ['chuanapi', 'orangesoda'];
// windows: hours parameter, display grid (n cells × s seconds; aligned to UTC+8 midnight / hour)
export const WIN = { '24h': { h: 24, n: 24, s: 3600 }, '7d': { h: 168, n: 28, s: 21600 }, '30d': { h: 720, n: 30, s: 86400 } };
export const ROT = { '24h': 1, '7d': 6, '30d': 24 }; // rolling refresh: 1/ROT of the SKUs per hour
// 30d per-model responses for kuaipao (5-minute buckets) are ~2.5 MB — too much CPU for one Free-plan invocation; its 30d falls back to 7d.
export const SKIP = { '30d': { kuaipao: true } };
// responses too big for one invocation are requested one group at a time (&group=G returns only that group's series; no model summary)
export const PER_GROUP = { '7d': { kuaipao: true } };
// estimated response size (KB) per vendor/window (measured 2026-11-29); refined at run time from h:status.sizes
export const EST_KB = {
  '24h': { kele: 26, kuaipao: 64, polo: 15, apiyi: 10, yomi: 21, coderelay: 13, newcodex: 7, t91: 10, zerocat: 11, kabuai: 2, routek: 8, velamost: 8, nikoapi: 49, susu: 1, easyapi: 9, centos: 17, ejj: 1, chongche: 7 , modelsell: 8, ccode: 8, tokunex: 8, vxapi: 8, dragonapi: 8, apifoo: 8, api88: 8, gwlink: 8, aruhub: 8, moeapi: 8, kapibala: 8, hajimi: 8, moyuu: 8, yuanqiaoyun: 8, cheapai: 10, wcai: 8, shushutoken: 8, yjapi: 8, metarouters: 8, weeklyday: 8, yunzhuhub: 8, dragapi: 8, ssnai: 8, ccapi: 8, topapi: 8, xxapi: 8, passion8: 8, tiboapi: 8, ideastead: 8, code9527: 8, wukong: 8, yuboar: 8, apipaths: 8, zzshu: 8, chenmoai: 8, jiuzhan: 8, liangxinapi: 8, taleapi: 8, taicu: 8, blanka: 8, juziai: 8, jiushi: 8, akiyo: 8, moxin: 8, novai: 8, lapih: 8, routeeasy: 8, akane: 8, cofinapi: 8, tuturu: 8, xwtb: 8, cocoapi: 8, tokennova: 8, myapiai: 8, yanapi: 8, aisonnet: 8, llqllq: 8, keeps: 8, ciyuanshen: 8, xingpan: 8, hhapixyz: 8, ggwk1: 8, chimeapi: 8, qsjyai: 8, chatnewai: 8, gaoruoheng: 8, qingyuntop: 8, v7777777api: 8, botcf: 8, qiyiguo: 8, nbility: 8, ekan8: 8, ezkielyna: 8, biezou: 8, zzzrouter: 8, zhongygod: 8, oairoute: 8, bbww: 8, uiuihao: 8, t8api: 8, foxrouter: 8, v4sapi: 8, rootflowai: 8, xiaoyaoxx: 8, du4s: 8, ailyyzdk: 8, aiapi: 8, kpzhu: 8, openainext: 8, xycai: 8, getezo: 8, linsu: 8, itmessenger: 8, aimoniker: 8, koalaapi: 8, gemai: 8, lsapi: 8, lconai: 8, byesu: 8},
  '7d': { kele: 158, kuaipao: 543, polo: 113, apiyi: 60, yomi: 146, coderelay: 81, newcodex: 47, t91: 60, zerocat: 61, kabuai: 5, routek: 30, velamost: 30, nikoapi: 51, susu: 2, easyapi: 64, centos: 110, ejj: 2, chongche: 17 , modelsell: 32, ccode: 32, tokunex: 32, vxapi: 32, dragonapi: 32, apifoo: 32, api88: 32, gwlink: 32, aruhub: 32, moeapi: 32, kapibala: 32, hajimi: 32, moyuu: 32, yuanqiaoyun: 32, cheapai: 40, wcai: 32, shushutoken: 32, yjapi: 32, metarouters: 32, weeklyday: 32, yunzhuhub: 32, dragapi: 32, ssnai: 32, ccapi: 32, topapi: 32, xxapi: 32, passion8: 32, tiboapi: 32, ideastead: 32, code9527: 32, wukong: 32, yuboar: 32, apipaths: 32, zzshu: 32, chenmoai: 32, jiuzhan: 32, liangxinapi: 32, taleapi: 32, taicu: 32, blanka: 32, juziai: 32, jiushi: 32, akiyo: 32, moxin: 32, novai: 32, lapih: 32, routeeasy: 32, akane: 32, cofinapi: 32, tuturu: 32, xwtb: 32, cocoapi: 32, tokennova: 32, myapiai: 32, yanapi: 32, aisonnet: 32, llqllq: 32, keeps: 32, ciyuanshen: 32, xingpan: 32, hhapixyz: 32, ggwk1: 32, chimeapi: 32, qsjyai: 32, chatnewai: 32, gaoruoheng: 32, qingyuntop: 32, v7777777api: 32, botcf: 32, qiyiguo: 32, nbility: 32, ekan8: 32, ezkielyna: 32, biezou: 32, zzzrouter: 32, zhongygod: 32, oairoute: 32, bbww: 32, uiuihao: 32, t8api: 32, foxrouter: 32, v4sapi: 32, rootflowai: 32, xiaoyaoxx: 32, du4s: 32, ailyyzdk: 32, aiapi: 32, kpzhu: 32, openainext: 32, xycai: 32, getezo: 32, linsu: 32, itmessenger: 32, aimoniker: 32, koalaapi: 32, gemai: 32, lsapi: 32, lconai: 32, byesu: 32},
  '30d': { kele: 558, polo: 734, apiyi: 266, yomi: 164, coderelay: 329, newcodex: 103, t91: 60, zerocat: 162, kabuai: 30, routek: 100, velamost: 100, nikoapi: 51, susu: 6, easyapi: 122, centos: 400, ejj: 6, chongche: 22 , modelsell: 96, ccode: 96, tokunex: 96, vxapi: 96, dragonapi: 96, apifoo: 96, api88: 96, gwlink: 96, aruhub: 96, moeapi: 96, kapibala: 96, hajimi: 96, moyuu: 96, yuanqiaoyun: 96, cheapai: 120, wcai: 96, shushutoken: 96, yjapi: 96, metarouters: 96, weeklyday: 96, yunzhuhub: 96, dragapi: 96, ssnai: 96, ccapi: 96, topapi: 96, xxapi: 96, passion8: 96, tiboapi: 96, ideastead: 96, code9527: 96, wukong: 96, yuboar: 96, apipaths: 96, zzshu: 96, chenmoai: 96, jiuzhan: 96, liangxinapi: 96, taleapi: 96, taicu: 96, blanka: 96, juziai: 96, jiushi: 96, akiyo: 96, moxin: 96, novai: 96, lapih: 96, routeeasy: 96, akane: 96, cofinapi: 96, tuturu: 96, xwtb: 96, cocoapi: 96, tokennova: 96, myapiai: 96, yanapi: 96, aisonnet: 96, llqllq: 96, keeps: 96, ciyuanshen: 96, xingpan: 96, hhapixyz: 96, ggwk1: 96, chimeapi: 96, qsjyai: 96, chatnewai: 96, gaoruoheng: 96, qingyuntop: 96, v7777777api: 96, botcf: 96, qiyiguo: 96, nbility: 96, ekan8: 96, ezkielyna: 96, biezou: 96, zzzrouter: 96, zhongygod: 96, oairoute: 96, bbww: 96, uiuihao: 96, t8api: 96, foxrouter: 96, v4sapi: 96, rootflowai: 96, xiaoyaoxx: 96, du4s: 96, ailyyzdk: 96, aiapi: 96, kpzhu: 96, openainext: 96, xycai: 96, getezo: 96, linsu: 96, itmessenger: 96, aimoniker: 96, koalaapi: 96, gemai: 96, lsapi: 96, lconai: 96, byesu: 96},
};
export const BATCH_KB = 50;      // response bytes parsed per batch invocation (v20: 100 → 50; Workers CPU ≈ 3–5 × node; 100 KB batches reached 15–26 ms)
export const BATCH_JOBS = 5;     // requests per batch invocation (v20: 20 → 5 — CPU follows the number of fetches more than bytes: 10 small 24h jobs reached 18–20 ms)
export const PER_HOST = 4;       // parallel requests per site
export const LOW_BUCKETS = 3;    // fewer raw buckets with data than this → low sample (neutral colour on the page)
export const PROBE = 8;        // v19c: flags bit 8 = value from an active probe (not real traffic); internal only, the page ignores it
export const LOW_REQ = 20;       // sources with request counts: fewer requests → low sample
export const TPS_MAX = 1000;     // site-reported avg_tps above this is bogus
export const FETCH_MS = 25000;
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
export const TZ_OFF = 8 * 3600;

export function gridEnd(w, nowSec) { // end of the current cell (cells aligned to UTC+8)
  const s = WIN[w] ? WIN[w].s : 3600;
  return Math.ceil((nowSec + TZ_OFF) / s) * s - TZ_OFF;
}
export function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function tsOf(x) { // epoch seconds from a number, ISO string, or the sandbox's rewritten 'Sun 2026-11-29 4:00 PM JST (UTC+09:00)'
  if (typeof x === 'number') return x > 1e12 ? Math.floor(x / 1000) : x;
  if (!x) return null;
  const m = /(\d{4}-\d{2}-\d{2}) (\d{1,2}):(\d{2}) (AM|PM) [A-Z]+ \(UTC([+-]\d{2}):(\d{2})\)/.exec(x);
  if (m) {
    const h = (Number(m[2]) % 12) + (m[4] === 'PM' ? 12 : 0);
    return Math.floor(Date.parse(`${m[1]}T${String(h).padStart(2, '0')}:${m[3]}:00${m[5]}:${m[6]}`) / 1000);
  }
  const t = Date.parse(x); return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}
const r2 = x => Math.round(x * 100) / 100;
const r1 = x => Math.round(x * 10) / 10;
// bucket (ts, value) pairs into n cells of s seconds ending at e; cell = unweighted mean (or weighted when w given)
export function cells(pairs, e, n, s) {
  const sum = new Float64Array(n), wt = new Float64Array(n);
  for (const [t, v, w] of pairs) {
    if (v == null || t == null) continue;
    const i = n - 1 - Math.floor((e - 1 - t) / s);
    if (i < 0 || i >= n) continue;
    const ww = w == null ? 1 : w; if (!ww) continue;
    sum[i] += v * ww; wt[i] += ww;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = wt[i] ? r1(sum[i] / wt[i]) : null;
  return out;
}
// one health entry: [success %, ttft ms, tps, flags, grid end (epoch s), cells|null]; flags: 1 model-wide, 2 low sample, 4 partial history
export function entry(sr, ttft, tps, flags, e, series) {
  const ok = series && series.some(x => x != null);
  return [sr == null ? null : r2(sr), ttft ? Math.round(ttft) : null, tps && tps <= TPS_MAX ? r1(tps) : null, flags, e, ok ? series : null];
}
export const frag = (k, v) => JSON.stringify(k) + ':' + JSON.stringify(v);
