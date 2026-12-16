# 中转站模型价格比价页 · GitHub 版

把中国 LLM API 中转站的模型单价放在同一张表里：同一模型哪家最便宜、哪家能用。
这是 Cloudflare 版（model-api.sd3n.shop）的并行试运行版，数据口径完全一致，
vendor 抓取模块与 CF 版逐字共享（`src/vendors/`、`src/lib/`），只有编排层不同。

## 架构

- **页面**：纯静态 `site/index.html`，GitHub Pages 托管。首屏只下索引 + 最便宜分片
  （约 1.1MB），切模型/搜索/厂商筛选时按需拉 `data/shard-*.json`；可用率
  `data/health-{24h,7d,30d}.json` 懒加载。
- **价格管线**：`scripts/fetch-prices.mjs`（Node ≥20，零依赖）。并发 12、单站超时 30s、
  启动抖动，逐家跑 vendor 模块 → 白名单/规范名/负价拦截（零价保留）→ 失败保留旧行
  （`state/rows/<id>.json`）→ `scripts/build.mjs` 生成分片 + `status.json` 到 `dist/`。
- **可用率管线**：`scripts/health.mjs`，公开来源（New-API `/api/perf-metrics`
  + 公开状态源），24h 全量、7d/30d 按小时轮转分片累积（与 CF 版同口径）。
  未覆盖厂商每天自动探针一次（New-API perf-metrics / Sub2API
  `/api/v1/channel-groups/status`，缓存 `state/health-discovery.json`），
  命中的自动加入每小时 plan，新站无需改代码。Sub2API 目前无公开可用率接口，
  该类厂商暂无可用率数据。
- **可用率快车道**：`scripts/health-fast.mjs` 每 5 分钟跑一轮，只跑 summary
  接口厂商（自动发现的 316 家 + 硬编码 New-API 站，1 请求/家）的 24h 窗口，
  模型级数值（`vendor|sku|*`），一轮约 1 分钟；逐分组细节与 7d/30d 仍由
  每小时慢车道维护。发布时基于最新 gh-pages 只合并 health 文件并用
  force-with-lease 重试（`scripts/publish-fast.sh`），不与慢车道/价格发布互相覆盖。
  Actions cron 最短 5 分钟且可能延迟，属准实时。
- **发布**：Actions 每天北京时间 04:00（UTC 20:00）跑价格、每小时跑可用率，
  `dist/` 以 orphan 单提交强推 `gh-pages` 分支——只存最新一份，仓库不膨胀。
  上一轮的 `state/` 随 gh-pages 一起发布，下一轮先取回，保证失败保留旧行和轮转累积。
  两个 workflow 共用 concurrency 组，不会互相覆盖。

## 与 CF 版差异

| | Cloudflare 版 | GitHub 版 |
|---|---|---|
| 托管 | Worker + KV | GitHub Pages 静态 |
| 额度 | KV 写入 1,000/天、CPU 10ms、50 子请求 | 无 KV/CPU 限制；Actions 分钟数见下 |
| 刷新按钮 | 有（需密钥） | **没有**（无服务器），只能等定时或手动触发 workflow |
| 定时精度 | cron 准点 | Actions cron **可能延迟**几分钟到几十分钟，高峰更久 |
| 登录类可用率 | KeKe/华龙/Sidrune/破晓/橙苏打 已接入（token 存 KV） | 未接入，页面状态里标「等待保存登录」；需把 token 放 Actions secrets 再接 |
| 手动快照厂商 | ChuanAPI/initapi/华龙按次/KeKe/Geek2Api/北辰/ClawNode/慧慧云/君の星辰 | 同左，原样迁移（数据在 `src/manual_rows.js`，核对日期见各行） |

## 已知风险

- **机房 IP 被拦**：Actions runner 是 Azure 机房 IP，部分站的 WAF 会拦（君の星辰已拦
  CF Worker，同理可能拦 GitHub）。被拦的站会保留旧行并在状态里标失败，不会出错误价格。
- **Actions 分钟账**：公开仓库 Actions 免费不限量；私有仓库每月 2,000 分钟。
  价格一轮约 3–6 分钟（每天 1 次），可用率一轮约 2–5 分钟（每天 24 次）——
  私有仓库光可用率就约 1,400–3,600 分钟/月，大概率超额。**建议公开仓库**，
  或私有 + 可用率降频（如每 3 小时）。
- **公开仓库 = 代码与 vendor 清单公开**。仓库不含任何密钥/token/账号；
  登录类可用率若接入，token 只放 Actions secrets，绝不进仓库。
- 数据分片每次全量重写约 20MB，gh-pages orphan 强推不留历史；但每次发布都要
  上传这 20MB，Actions 流量免费，无实际影响。

## 本地运行

```bash
node scripts/fetch-prices.mjs            # 全量抓价格 + 构建 dist/
ONLY=crab,kele node scripts/fetch-prices.mjs   # 抽样
node scripts/health.mjs                  # 可用率一轮（轮转）
node scripts/health-fast.mjs             # 快车道一轮（summary 厂商 24h）
FULL=1 node scripts/health.mjs           # 可用率全量种子
python3 -m http.server 8000 -d dist      # 本地看页面
```

## 硬规则（与 CF 版一致，改动前先读）

价格 = 站方价格页给访客显示的数字（含分组倍率），¥ 当页面显示 ¥ 时用 ¥，绝不换汇；
同模型不同分组各一行，默认输入价升序，「同模型最低」$ 与 ¥ 分开不合并；
白名单 Claude ≥4.5 / Gemini ≥3.5 / GPT ≥5.5 / Grok ≥4.7 / DeepSeek 仅 v4.1-flash 系 /
GLM ≥5.3 / Qwen ≥4 / Kimi ≥k3.1，负价拦截、零价保留；
同一模型只留一个规范名用于筛选，代号（Sol/Terra/Astra、Opus/Sonnet、Argon 等）保留区分；
只收默认中文、对公众开放、卖额度的站（纯签到公益站不收）；不碰 initapi。
