# 小叮当 × IP Test

ip.dingdang.de5.net —— 自写的 IP 检测站：出口检测、36 站分流透视、IP 体检、WebRTC/DNS 泄漏说明、浏览器指纹。部署目标 Cloudflare Pages + Pages Functions，域名 ip.dingdang.de5.net。

## 结构
- `public/index.html` 单文件前端（Hash 路由：#/ 首页、#/ip 体检、#/leak 泄漏、#/whoami 指纹、#/tools 工具）
- `functions/api/me.js` 本站出口（request.cf）
- `functions/api/intel.js` IP 体检聚合（ip-api.com 主、ipwho.is 备，10 分钟缓存）
- `functions/ip.js` / `functions/json.js` / `functions/text.js` CLI 接口
- `functions/_lib.js` 共享逻辑（下划线文件不生成路由）
- `worker.js` / 根目录 `index.html` 为早期单 Worker 版，保留参考，Pages 部署不用

## 部署（Pages）
方式一 GitHub 连接：Cloudflare 后台 Workers 和 Pages → 创建 → Pages → 连接 Git 仓库，构建命令留空，输出目录 `public`，项目名 `ip-test`；部署后在项目 Custom domains 添加 `ip.dingdang.de5.net`。
方式二 wrangler：`npx wrangler pages deploy public --project-name ip-test`（functions 目录需在项目根一并上传，用 `npx wrangler pages deploy` 在仓库根执行读取 wrangler.toml）。
本地预览：`npx wrangler pages dev public`（Functions 的 request.cf 本地为模拟值）。

## 注意
- 36 站 trace 跨域失败属正常（对方未开 CORS），成功率取决于目标站策略。
- ip-api.com 免费版仅 http 且有限额（约 45 次/分钟/IP），已加缓存并备 ipwho.is。
- DNS 泄漏纯前端测不准，页面内有说明与修法。
