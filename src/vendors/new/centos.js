// 2026-12-02 (linux.do daily) 君の星辰 ai.centos.hk: New-API rc.52, quota_display_type CNY, usd_exchange_rate 1 → the 模型广场 shows ¥ / 1M
// = base price × 分组倍率 × 1 (no $ view; Standard/Recharge toggle only). One row per public group. Per-call models ([次]…) skipped.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'centos', sym: '¥',
  label: '[君の星辰](https://ai.centos.hk/)',
  source: '[模型广场](https://ai.centos.hk/pricing) · [公开 API](https://ai.centos.hk/api/pricing)',
  recharge: '未找到公开比例（站内额度以人民币显示，汇率设置 1）',
  pricingUrl: 'https://ai.centos.hk/api/pricing', statusUrl: 'https://ai.centos.hk/api/status',
  rule: '页面显示 ¥ / 1M（quota_display_type=CNY，汇率 1，无 $ 视图）；价格 = 基础价 × 分组倍率',
  factor: sd => sd.usd_exchange_rate || 1,
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'CNY') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
