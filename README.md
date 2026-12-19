# 叮当 × IP Test

> **原站引用**：本项目引用 **长安 × IP Test（https://ip.qud.be/）** 的前端界面、CSS 与页面交互设计，在其基础上做了品牌本地化与后端重写。原站地址：<https://ip.qud.be/>

## 引用原站

- 原站：**长安 × IP Test** — <https://ip.qud.be/>
- 引用内容：页面结构（`index.html`）、完整样式（`css/style.css`）、前端页面逻辑（`js/main.js` 及 14 个模块）、Leaflet 资源、站点与品牌图标等。
- 本项目改动：品牌「长安 × IP Test」→「叮当 × IP Test」、品牌字「長」→「叮」、英文 `Changan` → `Dingdang`；原站硬编码域名 `ip.qud.be` 改为运行时读取当前 Host；移除原站 Cloudflare Insights 统计脚本；后端 Functions 与接口为本项目重新实现。
- 原站及其界面、文案、图标等权利归原站作者所有；本项目仅作界面引用与二次开发使用。

站点域名不写死：页面在运行时读取 `location.host` / `location.origin`，后端读取请求 Host，可部署到任意自定义域名（示例：`ip.dingdang.de5.net`）。

## 界面与前端

`public/` 下的页面结构与引用原站 <https://ip.qud.be/> 保持一致：

- `public/index.html`：单页应用（Hash 路由：#/、#/ip、#/ai、#/link、#/whoami、#/leak、#/trace、#/cloudflare、#/cloud、#/status、#/whois、#/tools 等）
- `public/css/style.css`：完整样式（浅色主题 `data-theme="light"` / `data-skin="plus"`）
- `public/js/main.js` + 14 个 ES module：`ai-cf.js`、`card-export.js`、`cdn.js`、`cloud-regions.js`、`dns.js`、`i18n.js`、`ip.js`、`probe.js`、`site-icons.js`、`split-matrix.js`、`trace.js`、`utils.js`、`webrtc.js`、`whoami.js`
- `public/vendor/leaflet/`：Leaflet 地图样式与脚本
- `public/site-icons/`：96 个站点/服务 SVG 图标
- `public/cdn-logo/`：11 个 CDN 品牌 SVG
- `public/favicon.svg`：品牌图标（長 → 叮）

品牌与域名替换：

- `长安 × IP Test` → `叮当 × IP Test`
- `長` → `叮`
- `Changan` → `Dingdang`
- 域名：原站的 `ip.qud.be` 硬编码已移除；页面文案、CLI 命令、卡片水印与文本报告均使用运行时主机名

> 原站原本注入的 Cloudflare Insights 统计脚本已移除，避免把本站访问数据发送到对方账号。

## 后端 Functions

| 路由 | 文件 | 用途 |
| --- | --- | --- |
| `/api/me` | `functions/api/me.js` | 本站边缘出口（CF 地理、ASN、协议、RTT、请求头） |
| `/api/ip-intel` | `functions/api/ip-intel.js` | IP 体检聚合：ip-api.com 主、ipwho.is 辅，10 分钟缓存，支持域名解析 |
| `/api/geoip-batch` | `functions/api/geoip-batch.js` | 分流结果批量 GeoIP（ip-api batch，最多 15 个 IP） |
| `/api/lookup` | `functions/api/lookup.js` | 反向地理详情（供「你是谁」使用） |
| `/api/rdap` | `functions/api/rdap.js` | IP / 域名 RDAP 注册信息（rdap.org，失败回退 RIR / Verisign） |
| `/api/ping` | `functions/api/ping.js` | 双层 RTT 探测（serverTimeMs / 协议 / 边缘握手 RTT） |
| `/api/status` | `functions/api/status.js` | 26 家官方服务状态（Statuspage API，60 秒缓存，`?fresh=1` 绕过） |
| `/ip` | `functions/ip.js` | 纯文本出口 IP |
| `/json` | `functions/json.js` | 结构化出口 JSON |
| `/text` | `functions/text.js` | 终端文本报告 |
| `/`（curl/wget） | `functions/_middleware.js` | 非 HTML Accept 返回终端文本，浏览器回退静态页面 |
| 路由白名单 | `public/_routes.json` | 仅 `/`、`/api/*`、`/ip`、`/json`、`/text` 触发 Functions，静态资源不经函数 |

共享逻辑集中在 `functions/_lib.js`（下划线文件不生成路由）。

## 部署（Cloudflare Pages）

方式一（GitHub 连接）：Cloudflare 后台 Workers 和 Pages → 创建 → Pages → 连接 Git 仓库，构建命令留空，输出目录 `public`，项目名 `ip-test`；部署后在项目 Custom domains 添加你的实际域名（例如 `ip.dingdang.de5.net`）。

方式二（wrangler）：

```bash
npx wrangler pages deploy public --project-name ip-test
```

本地预览：

```bash
npx wrangler pages dev public
```

## 注意

- ip-api.com 免费版仅支持 HTTP 且有限额（约 45 次/分钟/IP），已有 10 分钟实例内缓存并带 ipwho.is 备用。
- 36 站分流 / 60 站连通测试由浏览器直连各站 `/cdn-cgi/trace` 或图标发起，跨域失败属正常。
- `/api/status` 一次调用会并发访问 26 个 Statuspage 端点，请在 Cloudflare 子请求限额内使用（已加 60 秒缓存）。
- 所有分流探测均在浏览器本地发起，服务端只提供聚合查询接口。
- 换绑任意 Custom domain 无需改代码：页面与 `/text` 均按当前访问域名动态输出。
