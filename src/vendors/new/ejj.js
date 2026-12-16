// 2026-12-02 (linux.do daily) 哦鲸鲸公益 ejj.cc.cd: New-API rc.52, quota_display_type USD → the 模型广场 shows $ / 1M (no ¥ view)
// = base price × 分组倍率. Only one model (deepseek-v4.1-flash-1017), group default ×1. Registration via LinuxDO only; credit by redeem codes.
import { newapiExt } from './_v10_newapi_ext.js';
export default newapiExt({
  id: 'ejj', sym: '$',
  label: '[哦鲸鲸公益](https://ejj.cc.cd/)',
  source: '[模型广场](https://ejj.cc.cd/pricing) · [公开 API](https://ejj.cc.cd/api/pricing)',
  recharge: '不支持充值（公益站，额度靠站长在 linux.do 发放的兑换码）',
  pricingUrl: 'https://ejj.cc.cd/api/pricing', statusUrl: 'https://ejj.cc.cd/api/status',
  rule: '页面显示 $ / 1M（无 ¥ 视图）；价格 = 基础价 × 分组倍率',
  checkStatus: sd => {
    if (sd.quota_display_type && sd.quota_display_type !== 'USD') throw new Error('display type changed: ' + sd.quota_display_type);
  },
});
