// Canonical model name (v8, 2026-11-27). One name per real model across vendors, used for:
//   - the page's 规范模型组 dropdown / grouping (row.canon, row.canonKey)
//   - the "同 SKU 最低" comparison key (identOf in common.js → canonCompareKey)
// The original SKU stays in values[1]; what was stripped is recorded in 条件/档位 (values[4]).
//
// Stripped (same model, only a channel / alias / mode of it):
//   vendor path prefixes (openai/, x-ai/, google/, ~anthropic/ …), ":batch"/":free"-style suffixes,
//   channel tags (leading coding-/cc-/kiro-/alicloud-/azure-/cloudflare-; trailing -openai-compact/-disc/-特价/-expires-on-NNNN/-tiered),
//   date stamps (-2026-04-23, -20251001, -260910, @20240307, -1017, -06-17), "-latest" when the SKU also has a version,
//   reasoning-effort / thinking variants (-xhigh/-high/-medium/-low/-minimal, -thinking, -think, -nothinking, -thinking-*, -thinking-NNN).
// Kept distinct (different model or different price class): pro, flash vs flash-lite vs flashx, highspeed, prime, legal, preview,
//   fast / build-fast, tts, live, image, and unversioned aliases (claude-opus-latest stays "Claude Opus Latest").
// Batch rows are a separate comparison class (async half-price mode), so the lowest-price key appends " [batch]".

// 2026-12-02: gf- (崇澈 ChongChe「GPT福利」channel copies, gf-gpt-6.2-astra = gpt-6.2-astra) added as a leading channel tag
const LEAD_CHANNEL = /^(coding|cc|kiro|alicloud|azure|cloudflare|gf)[-_]/;
// v12 (2026-11-28, user: 「不用单独出来…后面上的站点新上模型了怎么办」): price-tier and channel/route markers are variants of the same model,
// never a new canonical model. Recorded in 条件/档位 as "变体：价格档 …" / "变体：渠道标记 …". Matched as whole dash-separated tokens.
//   price tiers: economy, eco, cheap, discount/disc, 特价, 限时(特价), promo, sale, standard/std, vip/svip, premium
//   channel/route: official, 官转, 官方, 逆向, 反代, 渠道N / 线路N / 通道N, a bare -0 after a word token, bracketed tags 【特价】/(官转)
//   date stamps in YYMMDD / YYYYMMDD / YYYY-MM-DD (and the older MMDD forms); :tags (:free, :floor, :nitro …) via the suffix loop
// NOT stripped (genuinely different models): preview, pro, flash / flash-lite / flashx, highspeed, prime, mini/nano, tts/live, legal, fast/build-fast.
const TIER_WORDS = ['economy', 'eco', 'cheap', 'discount', 'disc', '限时特价', '特价', '限时', 'promo', 'sale', 'standard', 'std', 'vip', 'svip', 'premium'];
// v18: susu.wiki channel/route codes (raw channel ysccraw, jailbreak-preset channels baobao/baobaopj, group codes gm007/buzz08, self-hosted cyber)
const CHANNEL_WORDS = ['openai-compact', 'compact', 'tiered', 'official', '官转', '官方', '逆向', '反代', 'ysccraw', 'baobaopj', 'baobao-pj', 'baobao', 'gm007', 'buzz08', 'cyber-fast', 'cyber'];
const TIER_RE = new RegExp('-(' + TIER_WORDS.join('|') + ')$');
const CHANNEL_RE = new RegExp('-(' + CHANNEL_WORDS.join('|') + '|(?:特价)?(?:渠道|线路|通道)[a-z0-9一二三四五六七八九十]*|优质渠道)$');
const LEAD_TIER = new RegExp('^(' + TIER_WORDS.join('|') + ')[-_]');
const BRACKET = /[-\s]*[\[(【（]([^\])】）]+)[\])】）]$/;
const EFFORT = new Set(['xhigh', 'high', 'medium', 'low', 'minimal']);
const EFFORT_ZH = { xhigh: 'xhigh', high: 'high', medium: 'medium', low: 'low', minimal: 'minimal' };

// v19 (2026-12-14, user: 「统一口径 同一模型只留一个名字用于筛选」): variant suffixes that are the same model
// in a different channel/mode merge into the base name — uncensored/abliterated （破限版）, free, fast/build-fast
// （速度档）, build/tools/fp/extra/any/抗截断 channel builds, and trailing single-letter channel codes
// (claude-fable-5-q, gpt-6.2-sol-d, deepseek-v4.1-flash-g). Recorded in 条件/档位 as channel markers.
// Still distinct: family + version + codename/tier word (Opus/Sonnet/Sol/Astra/Argon…).
// v19b (2026-12-14, user: 「连 Flash-Lite/FlashX/TTS 也全并」): tier/modality suffixes merge too —
// pro, prime, legal, highspeed, flash/flash-lite/flashx, tts/live/transcribe/stt/sonar, max (all families).
const VARIANT_WORDS = ['uncensored', 'abliterated', 'advisor', 'free', 'build-fast', 'fast', 'build', 'tools', 'fp', 'extra', 'any', '抗截断', 'ab',
  'pro', 'prime', 'legal', 'highspeed', 'flash-lite', 'flashx', 'flash', 'tts', 'live', 'transcribe', 'stt', 'sonar', 'max',
  'cursor', 'ultrafast', 'maxthinking', 'ccmax', 'cyber', 'preview', 'chat',
  'kiro', 'search', 'stable', 'pool', 'instant', 'token', 'aistudio', 'vertex', 'aws', 'lite', 'translate',
  'xp', 'gk', 'bsx', 'po', '8x', 'vision', 'all', 'heretic', 'du', 'plus', '特惠',
  'orbit', 'ultra', 'pj', 'zj', 'global', 'aix', 'lingxi', 'wps', 'healthcare', 'law', 'rosalind',
  // 2026-12-16 full-pool batch junk variants
  '1m', 'go', 'liang', 'quantity', 'ov', 'hs', 'sg', 'un', 'hc', 'az', 'aeon', 'a6', 'vt', 'pack',
  '按量', 'codex', 'heavy', '三倍速版', 'value', 'coding', 'amx', 'nsfw', '3rd', '自部署后训练', '自部署', 'thinning',
  // 2026-12-16 expansion batch junk variants (channel/mode suffixes)
  'azure', 'special', 'yuholt', 'supergrok', 'selfhost', 'count', 'enterprise', 'canvas', 'deepsearch',
  'extended', 'anti-truncation', 'express', 'cc', 'asr', 'ocr', 'ark', 'ds1017', '12x', 'gao', 'nv', 'file', '23', '60', '2\.5',
  // 2026-12-16: deepseek-v4.1-flash-deep mode suffix
  'deep',
  // 2026-12-17: gift-group / web-task channel suffixes (glm-5.4-赠品, gemini-4-neon-webtask)
  '赠品', 'webtask',
  // 2026-12-17 expansion batch (1242 vendors) junk variants
  'auto', 'hp', 'sp', 'cf', 'x2', 'flatcost', 'per-call', 'percall', 'call', 'times', 'once', 'group', 'original',
  'agentic', 'ultracode', 'power', 'time', 'tt', 'agv', 'armor', 'as', 'c1', 'cli', 'resist', 'web', 'nova',
  'geminimode', 'deprecated', 'derestricted', 'apex', 'qm', 'hk', 'ad', 'buddy', 'gb300', 'us', 'zbs',
  'ads', 'with-ads', 'mod', 'toy', 'uu', 'wb', 'pojia', 'offical', 'peak', 'ext', 'fg', 'qc', 'lossless', 'csf',
  'basispoints', 'cc-format', 'format', 'daybreak-blue', 'decisions', 'kedaya', 's1', 'fk', 'none', 'new', 'spot',
  'v1', '优质', '微注入', '0注入', '正价次', '按次', '备用', '企业特供', '特价优质', '高质量', '优惠', '宝宝', '听话', '大白话', '满血pro', '高速版', '次',
  // 2026-12-17 expansion batch 2 junk variants (claude-*-middle tier, glm-*-trial)
  'middle', 'trial',
  // 2026-12-18: 1800-vendor batch junk tails (canon 60→213) — region codes, channel names, tier words
  'uk', 'fr', 'jp', 'th', 'vn', 'de', 'gb', 'sa', 'ca', 'it', 'bd', 'ce', 'bc', 'xz', 'oc', 'ep', 'hq', 'ci', 'tf', 'wm', 'rp',
  'dsh', 'guan', 'backup', 'antigravity', 'anti', 'antitrunc', 'anyrouter', 'agentrouter', 'chatsflow', 'chatflows',
  'nofx', 'justwoker', 'xinjianya', 'qiandao', 'official-key', 'jailbreak', 'mistral', 'tk001', 'wsjj', 'jzyj',
  'curosr', 'fake', 'mini', 'reasoning', 'control', 'fp8', 'pro5x', 'claude', '官代', '超级特价', '原价',
  'exp', 'review', 'private',
  // 2026-12-18 push build (canon 81 vs offline 69): direct-route / platform / disabled / obliteratus tails
  'direct', 'sub2api', 'disabled', 'obliteratus',
  // 2026-12-18 ChuanAPI snapshot: gpt-5.6-sol-dynamic (tiered billing mode suffix)
  'dynamic',
  // 2026-12-19: AIS channel tail (「Hu」gemini-4-hydrogen-AIS-Token → Gemini 4 Hydrogen)
  'ais',
  // 2026-12-19 push build (canon 71 vs offline 70): sss channel-code tail (deepseek-v4.1-flash-1214-sss)
  'sss',
  // 2026-12-22 build (canon 68→84): -eap early-access channel tail (12 one-row names), truncated
  // -compac (=compact, gpt-6.2-astra-compac), -GA release-stage tail (deepseek-v4.1-flash-GA)
  'eap', 'compac', 'ga',
  // 2026-12-24 build (canon 79→83): research/ollama/obliterated/unrestricted mode tails,
  // GLM-5.3-Flash-Base-navice channel tail, deepseek-…-uf-A01 channel code
  'research', 'ollama', 'obliterated', 'unrestricted', 'base', 'navice', 'uf',
  // 2026-12-24 push build (canon 75 vs offline 72): ovoneai/xf channel tails, -slow speed tier
  'ovoneai', 'xf', 'slow',
  // 2026-12-25 build (canon 73→75): -decision mode tail (gpt-6-luna-decision, cf. decisions),
  // -comum channel tail after date (deepseek-v4.1-flash-1017-comum)
  'decision', 'comum',
  // 2026-12-25 expansion precheck: -flat fixed-price tier / -nopeak off-peak tier
  // (deepseek-v4.1-flash-flat, deepseek-v4.1-flash-nopeak)
  'flat', 'nopeak', 'offpeak',
  // 2026-12-25 expansion build: -unaligned mode tail (9 one-row names)
  'unaligned',
  // 2026-12-29 build (canon 101, 27 new vs known): channel-code tails -py/-np/-jh/-lc,
  // -redteam-star mode tail, trailing -pure tier word (mid-SKU pure stripped in canonOf)
  'py', 'np', 'jh', 'lc', 'redteam', 'star', 'pure',
  // 2026-12-31 build: GPU-deployment + quantization tails (glm-5.4-hopper-w4a8-auto, mirror pair
  // site/wulusai; cf. gb300/fp8 above) merge into the base model
  'hopper', 'w4a8', 'w8a8'];
const VARIANT_RE = new RegExp('-(' + VARIANT_WORDS.join('|') + ')$');

function stripOnce(s, tags) {
  let m;
  // 2026-12-16: full date stamp first — numeric variant words ('23', '60') otherwise eat the day
  // (gpt-5.5-2026-04-23 → -23 stripped, leaving unparseable -2026-04 → "GPT-5.5 2026 04")
  if ((m = /(?:-|@)(\d{4}-\d{2}-\d{2}|\d{8})$/.exec(s)) && m.index > 0) { tags.date.push(m[1]); return s.slice(0, m.index); }
  // 2026-12-18: date + channel number tail (deepseek-v4.1-flash-1214-012)
  if ((m = /-(\d{4}-\d{3})$/.exec(s)) && m.index > 0 && /[a-z]/.test(s.slice(0, m.index).split('-').pop())) { tags.date.push(m[1]); return s.slice(0, m.index); }
  // v19: variant suffixes (same model, different channel/mode)
  // 2026-12-17 (user: 「glm的 把flash的分出来」): GLM Flash is its own canonical name —
  // flash/flashx/flash-lite on a glm-* SKU are kept (flashx/flash-lite normalized to flash in canonOf),
  // every other family still merges Flash into the base name.
  if ((m = VARIANT_RE.exec(s)) && m.index > 0) {
    if (/^glm-/.test(s) && (m[1] === 'flash' || m[1] === 'flashx' || m[1] === 'flash-lite')) return null;
    tags.channel.push(m[1]); return s.slice(0, m.index);
  }
  // 2026-12-30 build (canon 92, 19 new junk names): generic channel-code tails, so the
  // next code of each class merges without a new word-list entry. All require a version
  // digit before the tail, so a bare family name is never eaten.
  // - two letters + two digits (deepseek-…-1214-BD01, kimi-k3.2-flash-ac01/-ct01)
  if ((m = /-([a-z]{2}\d{2})$/.exec(s)) && /\d/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // - cache-rate tail (gpt-6.1-sol-95缓 = 95% cache channel; CJK strip alone leaves -95)
  if ((m = /-(\d+%?缓)$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // - letter + digit (gemini-4-carbon-s3; generalizes the e3/a6/t2/x2/s1 codes above)
  if ((m = /-([a-z]\d)$/.exec(s)) && /\d/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // - two-letter channel/region code (claude-*-xq; the word list already carries ~40 of
  //   these: hp/rp/cc/uk/us/hk/… — codenames and tier words are longer than two letters)
  if ((m = /-([a-z]{2})$/.exec(s)) && /\d/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // - channel word after -flash (deepseek-v4.1-flash-TEfuli): Flash merges into the base
  //   name for every family except GLM, where flash itself is kept and only the tail goes
  if ((m = /-flash-([a-z]+)$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index + 6); }
  // v19d: junk trailing digit (claude-sonnet-5.5-5 repeat, deepseek-v4.1-flash-1 channel number)
  // v20 (2026-12-16): dash-minor triple repeat claude-sonnet-5-5-5 (5.5 + junk -5); double 5-5 is the real version, keep
  if ((m = /-(\d)-\1-\1$/.exec(s))) { tags.channel.push(m[1]); return s.slice(0, -2); }
  if ((m = /-(\d)$/.exec(s))) {
    const rest = s.slice(0, m.index);
    if (rest.endsWith('.' + m[1]) || VARIANT_WORDS.includes(rest.split('-').pop())) { tags.channel.push(m[1]); return rest; }
  }
  // v19: trailing single-letter channel code after a versioned model (…-5-q, …-flash-g); never eat a real name
  if ((m = /-([a-z])$/.exec(s)) && /\d/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // trailing channel tags
  // v12: shared word lists above; bracketed tags first
  if ((m = BRACKET.exec(s)) && m.index > 0) { const w = m[1].trim(); (TIER_WORDS.includes(w) ? tags.tier : tags.channel).push(w); return s.slice(0, m.index); }
  if ((m = CHANNEL_RE.exec(s))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  if ((m = TIER_RE.exec(s))) { tags.tier.push(m[1]); return s.slice(0, m.index); }
  // v18: jailbreak-preset channel written without a separator (…-1017破甲, gemini-4-argon baobao破甲) → channel marker
  if ((m = /[\s-]*((?:baobao)?(?:破甲|特调))$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // 2026-12-19: numbered cyber channel tail (deepseek-v4.1-flash-1214-cyber2)
  if ((m = /-(cyber\d+)$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // 2026-12-18: glued CJK / emoji tails (claude-opus-5-5华强北满血, deepseek-v4.1-flash自部署, glm-5.3-flash-🐼)
  // 2026-12-19: CJK slogan tail may carry trailing punctuation (gpt-6.3-astra-官方不崩我不崩！)
  if ((m = /-?([一-鿿]+)[!！。.,，、~～]*$/.exec(s)) && m.index > 0 && /[a-z0-9]$/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  if ((m = /-?([^\x00-\x7f]+)$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // 2026-12-18: context-size / multiplier / numbered-tier tails (-350k, -x0.2, -特价2, -t2)
  if ((m = /-(\d+k|x\d+(?:\.\d+)?|特价\d+|t\d+|a\d{2})$/.exec(s)) && m.index > 0) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  // 2026-12-25 expansion precheck: bare context-size tail -128/-256/-512/-1024 blocking
  // flash merge ([按量]gemini-3.8-flash-128); codename + -e<digit> channel code (gpt-6-astra-e3)
  if ((m = /-(128|256|512|1024)$/.exec(s)) && m.index > 0 && /[a-z]/.test(s.slice(0, m.index).split('-').pop())) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  if ((m = /-(sol|terra|luna|astra|mercury|opus|sonnet|haiku|fable|mythos|argon|carbon|hydrogen|neon|barium|helium)-(e\d)$/.exec(s))) { tags.channel.push(m[2]); return s.slice(0, m.index + m[1].length + 1); }
  // v18/v19: -max handled by VARIANT_WORDS above (all families merge, incl. Qwen 4 Max → Qwen 4)
  // v18: a bare channel number -2…-9 after an already dotted / v-version (deepseek-v4.1-flash-2, glm-5.3-2); claude-opus-5 untouched
  if ((m = /-([2-9])$/.exec(s)) && /(\d\.\d|(^|-)v\d)/.test(s.slice(0, m.index))) { tags.channel.push(m[1]); return s.slice(0, m.index); }
  if ((m = /-0(\d?)$/.exec(s)) && /[a-z]/.test(s.slice(0, m.index).split('-').pop())) { tags.channel.push('0' + m[1]); return s.slice(0, m.index); } // v18: -0N too
  if ((m = /-(?:expires|explres)-on-\d+$/.exec(s))) { tags.channel.push(m[0].slice(1)); return s.slice(0, m.index); }
  // date stamps
  if ((m = /(?:-|@)(\d{4}-\d{2}-\d{2}|\d{8}|\d{6}|\d{2}-\d{4}|\d{2}-\d{2}|\d{4})$/.exec(s))) { // v10: + YYMMDD (-260910)
    // never eat a version: "-06-17"/"-1017" only when what remains still ends in a letter-bearing token or a dotted version
    const rest = s.slice(0, m.index);
    // 2026-12-20: doubled date tail (deepseek-v4-1-flash-1214-261214) — YYMMDD after an MMDD tail
    if (/[a-z]/.test(rest.split('-').pop()) || /\d\.\d+$/.test(rest) || /-\d-\d$/.test(rest) || m[0][0] === '@' || m[1].length >= 8 || (m[1].length === 6 && /-\d{4}$/.test(rest))) { tags.date.push(m[1]); return rest; }
  }
  // thinking variants
  if ((m = /-(?:extended-)?(?:thinking|think)(?:-(?:\*|\d+|all))?$/.exec(s))) { tags.effort.push(m[0].slice(1)); return s.slice(0, m.index); }
  if ((m = /-(?:nothinking|nothink)$/.exec(s))) { tags.effort.push(m[0].slice(1)); return s.slice(0, m.index); }
  // effort levels
  if ((m = /-([a-z]+)$/.exec(s)) && EFFORT.has(m[1])) { tags.effort.push(EFFORT_ZH[m[1]]); return s.slice(0, m.index); }
  return null;
}

const WORD = {
  claude: 'Claude', gpt: 'GPT', gemini: 'Gemini', grok: 'Grok', glm: 'GLM', kimi: 'Kimi', qwen: 'Qwen', deepseek: 'DeepSeek',
  flashx: 'FlashX', tts: 'TTS', pro: 'Pro', api: 'API',
};
function cap(w) {
  if (WORD[w]) return WORD[w];
  if (/^v\d/.test(w) || /^k\d/.test(w)) return w.toUpperCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** Canonical info for a SKU: { name, key, tags: {channel[], date[], effort[], suffix[]} } */
export function canonOf(sku) {
  // 2026-12-25 expansion precheck: junk after newline/control chars (MySQL warning pasted
  // into a SKU) or a |[...] pipe marker (claude-sonnet-4.5|[free]) is not part of the model
  let s = String(sku).split(/[\r\n\u0000-\u001f|]/)[0].replace(/^`|`$/g, '').replace(/-+$/, '').normalize('NFKC').replace(/[​-‍﻿]/g, '').trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-'); // 2026-12-16: space-separated SKUs (GPT-6 Sol, flash lite)
  s = s.replace(/【[^】]*】/g, '').replace(/-随时.*$/, ''); // bracketed junk notes mid-SKU (deepseek…【…】-随时失效无售后)
  const tags = { channel: [], tier: [], date: [], effort: [], suffix: [] };
  let m;
  s = s.replace(/^~+/, '');
  s = s.replace(/^[a-z]{2,3}:(?=[a-z])/, ''); // v19: region prefix (cn:glm-5.3-flash)
  if (s.includes('/')) s = s.slice(s.lastIndexOf('/') + 1);
  s = s.replace(/^~+/, '');
  // v19c: leading bracket channel tags ([按量]glm-5.3, 【官方价格】gpt-6-luna, [plus]…), possibly stacked
  // v20 (2026-12-16): round brackets too, stacked after square ones ([流萤](按量)gemini-3.8-flash)
  while ((m = /^[\[【(（]([^\]】)）]+)[\]】)）]\s*/.exec(s))) { tags.channel.push(m[1]); s = s.slice(m[0].length); }
  s = s.replace(/^(token|openai|z-ai|e2ee|ssvip|orcacyber)-/, ''); // v19c: vendor/route prefixes
  s = s.replace(/^(?:us\.)?anthropic\./, ''); // Bedrock ids: anthropic.claude-opus-5-v1:0
  // glued channel prefix with no separator (情感强化gemini-4-argon, Count-[官]gemini-3.8-flash):
  // cut everything before the family token when the SKU does not start with a family
  if (!/^(claude|gpt|gemini|glm|grok|qwen|kimi|deepseek)(-|$)/.test(s)) {
    const fm = /(claude|gpt|gemini|glm|grok|qwen|kimi|deepseek)-/.exec(s);
    if (fm && fm.index > 0) { tags.channel.push(s.slice(0, fm.index)); s = s.slice(fm.index); }
  }
  // 2026-12-16: channel prefixes before the family name (ag-/mf-/nexus-/chat-/官key:…)
  for (let i = 0; i < 3 && !/^(claude|gpt|gemini|glm|grok|qwen[\d.]*|kimi|deepseek)(-|$)/.test(s); i++) {
    const pm = /^[^\s:-]+[-:]/.exec(s);
    if (!pm) break;
    tags.channel.push(pm[0].slice(0, -1)); s = s.slice(pm[0].length);
  }
  s = s.replace(/-(haike|hukai|kaiku)(?=-|$)/, '-haiku').replace(/-hydroge(?=-|$)/, '-hydrogen').replace(/-fabel(?=-|$)/, '-fable'); // vendor misspellings
  s = s.replace(/^claude-(backup|kiro|pure)-(?=(opus|sonnet|haiku|fable|mythos)-)/, (m0, w) => { tags.channel.push(w); return 'claude-'; }); // claude-backup-sonnet-5-5; 2026-12-29 claude-pure-opus-5-6 (primerelay, 11 one-row names)
  s = s.replace(/-(flashx)gk$/, '-$1').replace(/-(pro)yy$/, '-$1'); // glued channel codes (glm-5.3-flashxgk, kimi-k3.1-proyy)
  s = s.replace(/-(ops|opue)(?=-)/, '-opus').replace(/-sennet(?=-)/, '-sonnet').replace(/-(astr|astrax|astro)(?=-|$)/, '-astra');
  s = s.replace(/-orchestrator-(?=(argon|carbon|hydrogen|neon)(-|$))/, '-'); // gemini-4-orchestrator-argon
  s = s.replace(/-(20\d\d)-(\d)-(\d)(?=-|$)/, '-$2.$3'); // claude-haiku-2025-4-5 = Haiku 4.5
  s = s.replace(/-(pro|flash|flash-lite|max|chat|codex)-(?=(argon|carbon|hydrogen|neon|sol|terra|luna|astra)(-|$))/, '-'); // gemini-4-pro-argon
  s = s.replace(/^am-(?=(?:gemini|claude|gpt|glm|grok|qwen|kimi|deepseek)-)/, ''); // v20: am-gemini-3.8-flash-tts channel prefix
  s = s.replace(/^官-/, ''); // v20: 官-deepseek-v4.1-flash （官方渠道标记）
  s = s.replace(/^按量[a-z寿眉]*-?/, ''); // v19c: 按量/按量k/按量寿眉 route prefix without brackets
  s = s.replace(/@.*$/, ''); // v19c: @kiro-claude-1 style channel suffix
  s = s.replace(/~.*$/, ''); // v19c: ~vip-<hash> channel suffix
  s = s.replace(/-[a-z]?池$/, '').replace(/号池$/, ''); // v19c: -a池/-d池 pool suffix; 2026-12-17: -pro号池
  s = s.replace(/^gpt-(\d)(\d)(?=-|$)/, 'gpt-$1.$2'); // v19c: gpt-56-sol → gpt-5.6-sol
  s = s.replace(/^(glm|grok)-(\d)(\d)(?=-|$)/, '$1-$2.$3'); // v20: glm-53 / grok-47 dotless shorthand
  s = s.replace(/^kimi-k(\d)(\d)(?=-|$)/, 'kimi-k$1.$2'); // v20: kimi-k31 → k3.1
  s = s.replace(/^(gpt-\d+(?:\.\d+)?)(sol|terra|luna|astra)(?=-|$)/, '$1-$2'); // v18: gpt-6sol-max → gpt-6-sol
  s = s.replace(/^claude-(\d+(?:[.-]\d+)?)-(opus|sonnet|haiku|fable|mythos)(?=-|$)/, (m0, v, t) => 'claude-' + t + '-' + v.replace('-', '.')); // v19c: claude-5.5-haiku / claude-5-5-haiku → claude-haiku-5.5
  s = s.replace(/-(cabon|carbo)(?=-|$)/, '-carbon'); // v19d: vendor misspellings of Carbon
  s = s.replace(/-so1(?=-|$)/, '-sol'); // 2026-12-16: vendor misspelling of Sol
  while ((m = /:([a-z0-9-]+)$/.exec(s))) { tags.suffix.push(m[1]); s = s.slice(0, m.index); }
  for (let i = 0; i < 4; i++) { // leading channel tags (kiro-, coding-) and price tiers (economy-, 特价-)
    if ((m = LEAD_CHANNEL.exec(s))) { tags.channel.push(m[1]); s = s.slice(m[0].length); continue; }
    if ((m = LEAD_TIER.exec(s))) { tags.tier.push(m[1]); s = s.slice(m[0].length); continue; }
    break;
  }
  // 2026-12-17: GLM FlashX / Flash-Lite fold into the GLM Flash canonical name (kept distinct from base GLM)
  if (/^glm-/.test(s)) s = s.replace(/-(flashx|flash-lite)(?=-|$)/, (m0, w) => { tags.channel.push(w); return '-flash'; });
  for (let i = 0; i < 8; i++) { const n = stripOnce(s, tags); if (n === null) break; s = n; }
  // "-latest" alias next to an explicit version (claude-3-5-sonnet-latest = Claude 3.5 Sonnet)
  if (/-latest$/.test(s) && /\d/.test(s.replace(/-latest$/, ''))) {
    tags.date.push('latest'); s = s.replace(/-latest$/, '');
    for (let i = 0; i < 8; i++) { const n = stripOnce(s, tags); if (n === null) break; s = n; }
  }
  // separators: qwen4 → qwen-4; claude-opus-4-5 / grok-4-7 → 4.5 / 4.7 (single-digit minor only); 2.0 → 2
  s = s.replace(/^qwen(?=\d)/, 'qwen-');
  s = s.replace(/(^|-)(\d+)-(\d)(?=-|$)/g, '$1$2.$3');
  // v10: dash-separated minor after a v/k version letter (deepseek-v4-1-flash → v4.1, kimi-k3-1 → k3.1)
  s = s.replace(/(^|-)([vk])(\d+)-(\d)(?=-|$)/g, '$1$2$3.$4');
  s = s.replace(/(^|-)(\d+)\.0(?=-|$)/g, '$1$2');
  // 2026-12-20: codenames belong to one family (Sol/Terra/Luna/Astra/Mercury=GPT,
  // Opus/Sonnet/Haiku/Fable/Mythos=Claude, Argon/Carbon/Hydrogen/Neon/Barium/Helium=Gemini);
  // a foreign codename (claude-6.1-sol) is a vendor-made label, strip it as channel marker
  const CODENAME_OWNER = { sol: 'gpt', terra: 'gpt', luna: 'gpt', astra: 'gpt', mercury: 'gpt', opus: 'claude', sonnet: 'claude', haiku: 'claude', fable: 'claude', mythos: 'claude', argon: 'gemini', carbon: 'gemini', hydrogen: 'gemini', neon: 'gemini', barium: 'gemini', helium: 'gemini' };
  const fam = (s.split('-')[0] || '').replace(/\d.*$/, '');
  s = s.split('-').filter((p, i) => {
    if (i > 0 && CODENAME_OWNER[p] && CODENAME_OWNER[p] !== fam) { tags.channel.push(p); return false; }
    return true;
  }).join('-');
  const parts = s.split('-').filter(Boolean);
  let name;
  if (parts[0] === 'gpt' && /^\d/.test(parts[1] || '')) name = ['GPT-' + parts[1], ...parts.slice(2).map(cap)].join(' ');
  else name = parts.map(cap).join(' ');
  name = name.replace(/\bFlash Lite\b/g, 'Flash-Lite');
  const key = name.toLowerCase();
  return { name, key, tags };
}

/** Key for the "同 SKU 最低" comparison: canonical model, batch kept as its own class. */
export function canonCompareKey(sku) { return compareKeyOf(canonOf(sku)); }
function compareKeyOf(c) {
  // v12: only :batch (async half price) and :free ($0) are their own comparison class; :floor/:nitro/… are routing tiers of the same model
  const sx = c.tags.suffix;
  return c.key + (sx.includes('batch') ? ' [batch]' : sx.includes('free') ? ' [free]' : '');
}

/** Human-readable note of what was stripped, for 条件/档位. Empty when nothing was stripped. */
export function canonNote(c) {
  const t = c.tags, out = [];
  if (t.suffix.length) out.push(t.suffix.map(x => (x === 'batch' ? 'Batch（异步批量）' : x === 'free' ? '免费版' : ':' + x)).join('、'));
  if (t.tier.length) out.push('价格档 ' + t.tier.join('、'));
  if (t.channel.length) out.push('渠道标记 ' + t.channel.join('、'));
  if (t.effort.length) out.push('推理档 ' + t.effort.join('、'));
  if (t.date.length) out.push((t.date.includes('latest') && t.date.length === 1 ? '别名 ' : '版本日期 ') + t.date.join('、'));
  return out.length ? '变体：' + out.join('；') : '';
}

/** Sets row.canon / row.canonKey and appends the variant note to 条件/档位 (idempotent). */
export function applyCanon(row) {
  const c = canonOf(row.values[1]);
  row.canon = c.name;
  row.canonKey = c.key;
  row.cmpKey = compareKeyOf(c);
  const note = canonNote(c);
  // v12: replace an earlier variant note (rows kept from KV may carry a note written by an older canon version)
  const cond = String(row.values[4] ?? '').replace(/(?:^|；)变体：.*$/, '');
  row.values[4] = note ? (cond ? cond + '；' + note : note) : cond;
  return row;
}

// canon cross-family codename fix live check 2026-12-20
