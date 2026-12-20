# 叮当 × IP Test

叮当 × IP Test：独立分模块 IP 分流、云选区测速与深度体检站点；前台为单页应用，后端由 Cloudflare Pages Functions 提供。站点域名不写死：页面在运行时读取 `location.host` / `location.origin`，后端读取请求 Host，可部署到任意自定义域名。

## 界面与前端

`public/` 下的前端结构：

- `public/index.html`：单页应用（Hash 路由：#/、#/ip、#/gfw、#/ai、#/link、#/whoami、#/leak、#/trace、#/cloudflare、#/cloud、#/status、#/whois、#/tools 等）
- `public/css/style.css`：完整样式（浅色主题 `data-theme="light"` / `data-skin="plus"`）
- `public/js/main.js` + 14 个 ES module：`ai-cf.js`、`card-export.js`、`cdn.js`、`cloud-regions.js`、`dns.js`、`i18n.js`、`ip.js`、`probe.js`、`site-icons.js`、`split-matrix.js`、`trace.js`、`utils.js`、`webrtc.js`、`whoami.js`
- `public/vendor/leaflet/`：Leaflet 地图样式与脚本
- `public/site-icons/`：96 个站点/服务 SVG 图标
- `public/cdn-logo/`：11 个 CDN 品牌 SVG
- `public/favicon.svg`：品牌图标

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
| `/api/blockcheck` | `functions/api/blockcheck.js` | IP 墙了没：ping.pe 全球节点探测；支持 `ping` / `ping6` / `chart` / `tcp` / `port` / `tcp6` / `dig` 等命令与 `interval` 2–60 / `dense`；长任务接口 `action=start` → 同一 stream 持续 `pingPoll` → `taskStop`，另有 MTR 流 `action=mtrPoll` / `mtrStop` |
| `/ip` | `functions/ip.js` | 纯文本出口 IP |
| `/json` | `functions/json.js` | 结构化出口 JSON |
| `/text` | `functions/text.js` | 终端文本报告 |
| `/`（curl/wget） | `functions/_middleware.js` | 非 HTML Accept 返回终端文本，浏览器回退静态页面 |
| 路由白名单 | `public/_routes.json` | 仅 `/`、`/api/*`、`/ip`、`/json`、`/text` 触发 Functions，静态资源不经函数 |

共享逻辑集中在 `functions/_lib.js`（下划线文件不生成路由）。

## 部署（Cloudflare Pages）

方式一（GitHub 连接）：Cloudflare 后台 Workers 和 Pages → 创建 → Pages → 连接 Git 仓库，构建命令填 `node scripts/stamp-assets.mjs`，输出目录 `public`，项目名 `ip-test`；部署后在项目 Custom domains 添加你的实际域名。

方式二（wrangler）：

```bash
node scripts/stamp-assets.mjs && npx wrangler pages deploy public --project-name ip-test
```

本地预览：

```bash
npx wrangler pages dev public
```

## 前端资源缓存与发布

Cloudflare Pages 会对 `.js` / `.css` 强制返回 `Cache-Control: public, max-age=14400`（4 小时），`_headers` 里的缓存设置无法覆盖。修改前端脚本或样式后：

1. 先执行 `node scripts/stamp-assets.mjs`，脚本会按内容哈希重写 HTML 引用与 JS 模块 `import` 的 `?v=` 版本号；
2. 再提交、部署。`index.html` 每次都会重新校验，新 HTML 指向的 `?v=` 已变化，浏览器会立即拉取新脚本；
3. 若 Pages 使用 Git 集成，可将构建命令设为 `node scripts/stamp-assets.mjs`（输出目录仍为 `public`），每次构建自动更新版本号。

## 注意

- ip-api.com 免费版仅支持 HTTP 且有限额（约 45 次/分钟/IP），已有 10 分钟实例内缓存并带 ipwho.is 备用。
- 36 站分流 / 60 站连通测试由浏览器直连各站 `/cdn-cgi/trace` 或图标发起，跨域失败属正常。
- `/api/status` 一次调用会并发访问 26 个 Statuspage 端点，请在 Cloudflare 子请求限额内使用（已加 60 秒缓存）。
- 所有分流探测均在浏览器本地发起，服务端只提供聚合查询接口。
- 换绑任意 Custom domain 无需改代码：页面与 `/text` 均按当前访问域名动态输出。
- “IP 墙了没”通过 ping.pe 全球节点做 ICMP / TCP 初筛，约需 8 秒；13 个中国大陆节点全部 100% 丢包且海外可达时判定为被墙（Blocked）；目标禁 ping、限速或只封 TCP 端口时可用 `tcp host:port` 验证端口。页面支持帮助/设置面板、`set interval=… dense_mode=…`、`#/gfw?target=…&interval=…&dense=…` 分享恢复、保存 HTML 快照、Bento 卡片风格的探测结果截图与 MTR 报告截图（可缩放预览/复制/下载 PNG）；节点表按 ping.pe 顺序展示全部节点（海外在前、中国在底）。检测改为与原站一致的单任务持续轮询：`start` 后同一 stream 在页面打开期间按 Interval 持续更新，离开页面才停止；`chart` 使用专用宽幅柱状图（按延迟平方根定高、>450ms 橙色、超时红色满高），悬停显示单次样本、点击复制；MTR 跟随普通 ping 任务同时启动并在后台轮询 MTR 流，点击表头展开全部或行内 show/hide 展开单节点报告时通常已就绪（报告以带表格线的表格展示，Last/Avg/Best/Worst/StDev/Loss 按 ping.pe 原站公式做动态背景着色），另有 `dig` / `bgp` 入口。

## 致谢

- 感谢 [ping.pe](https://ping.pe/) 提供全球 170+ 节点的 ICMP / MTR / TCP / DNS / BGP 探测服务；本项目的「IP 墙了没」功能使用其公开探测结果，并在命令格式、节点表布局、Chart 柱状图与 MTR 交互上参考了 ping.pe 的设计。
- 本站与 ping.pe 无隶属或合作关系；ping.pe 名称及相关权利归其所有者。

---

[Demo 站点](https://ip.dingdang.de5.net/)
