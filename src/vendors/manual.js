// Vendors that cannot be refreshed automatically: their last known rows (v5, verified 2026-11-27) are served as-is,
// marked refresh:"manual". Re-verify by hand and redeploy (worker/build_meta.py regenerates manual_rows.js).
export const MANUAL = {
  chuanapi: 'ChuanAPI /api/pricing 需登录（401）；公开模型目录 /models/ 只显示“起”价，与模型卡/模型广场的分组档位价不一致，保留上次人工核对值',
  initapi: 'initapi.ai 模型广场需登录（JWT 会话），不在 Worker 中保存用户会话',
  hualong_manual: '华龙 AI 按次/积分计费模型（非 token 计价），无逐 token 单价；token 计价模型由 hualong 自动刷新',
  kekecode: 'KeKe Code 模型广场需登录（Sub2API JWT），Worker 不保存登录会话；价格为 2026-12-18 登录后页面显示的实付价（YOUR PRICE 折后）',
  geek2api: 'Geek2Api 模型广场需登录（Sub2API JWT），登录有 Cap 人机验证，Worker 无法登录；价格为 2026-12-04 登录后页面显示的各分组实付价',
  beichen: '北辰 API 价格页「可用渠道」需登录（Sub2API JWT，登录有 Turnstile），模型广场关闭；Worker 不保存登录会话；价格为 2026-12-04 登录后页面显示值',
  clawnode: 'ClawNode 模型广场需登录（New-API rc.46，/api/pricing 需 Bearer 访问令牌），Worker 不保存登录会话；价格为 2026-12-04 登录后页面（标准显示、/1M）各分组实付价',
  huihuiyun: '慧慧云 模型广场需登录（自研后端，/api/v1/model-plaza 需 Authorization），Worker 不保存登录会话；全部模型按次计费，无逐 token 单价（2026-12-04 页面快照）',
};
