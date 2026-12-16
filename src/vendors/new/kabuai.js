// v18 (2026-11-29) KaBuai (api.kabuai.cn): New-API, quota_display_type CNY with usd_exchange_rate 1 → the 模型广场 shows ¥ / 1M
// = base price ($/1M quota) × 分组倍率 × 1 (标准 = 充值 view, identical numbers; no $ view). One row per public group
// (default, 满血; 夜间包 lists no token-priced model). Per-call models (deepseek / glm / qwen / kimi ¥0.005–0.02 per request) skipped.
// Checked on the page 2026-11-29: claude-fable-5-1 ¥10/¥50/¥0.25, claude-opus-5-5 ¥4/¥20/¥0.2 (default & 满血), gpt-6-sol ¥0.4/¥2/¥0.04.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'kabuai', sym: '¥',
  label: '[KaBuai](https://api.kabuai.cn/)',
  source: '[模型广场](https://api.kabuai.cn/pricing) · [公开 API](https://api.kabuai.cn/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1；充值页需登录）',
  pricingUrl: 'https://api.kabuai.cn/api/pricing', statusUrl: 'https://api.kabuai.cn/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1，无 $ 视图）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
