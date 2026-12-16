// 2026-12-02 (user-submitted) Bin API api.binzzz.xyz: Sub2API 2.4.19-custom, public model plaza (model_plaza_require_auth false)
// → "Your Price" $ / 1M = 官方价 × 分组倍率 (no ¥ view). UI follows the browser language (zh-CN html, Sub2API i18n).
// http:// redirects (308) to https://. Channel monitor is v1 active probes behind login → no availability.
import { sub2apiUsdVendor } from '../_sub2api_usd.js';
export default sub2apiUsdVendor('binzzz', 'https://api.binzzz.xyz/api/v1/model-plaza');
