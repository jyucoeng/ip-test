#!/usr/bin/env node
/**
 * 给 public 下的 JS/CSS 引用打内容哈希版本号。
 *
 * Cloudflare Pages 会对 .js / .css 强制返回 Cache-Control: public, max-age=14400，
 * _headers 里的缓存设置无法覆盖；只改文件内容时，浏览器最长会继续用旧脚本 4 小时。
 * 这里按 JS/CSS 内容计算一个短哈希，写入：
 *   - public/js/*.js 里的相对 import（./xxx.js -> ./xxx.js?v=<hash>）
 *   - public/index.html 里的 style.css / main.js / leaflet 引用
 *   - public/index.html 底部 <footer> 的人工语义版本号（APP_VERSION）
 *   - public/js/version.js 的 APP_VERSION 常量（供 JS 脚本引用，如截图水印）
 * index.html 是 max-age=0，每次都会取新的版本号。
 *
 * 发布时改 APP_VERSION（如 v1.0.1）再运行本脚本或重新部署即可。
 * 用法：node scripts/stamp-assets.mjs
 */

const APP_VERSION = "v1.0.1";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
const jsDir = path.join(pub, "js");
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith(".js")).sort();

const versionedFiles = [
  ...jsFiles.map((f) => path.join(jsDir, f)),
  path.join(pub, "css", "style.css"),
  path.join(pub, "vendor", "leaflet", "leaflet.css"),
  path.join(pub, "vendor", "leaflet", "leaflet.js"),
];

const IMPORT_RE = /(from\s+["'])(\.\/[A-Za-z0-9_.-]+\.js)(?:\?v=[0-9a-f]+)?(["'])/g;

function stripVersionQueries(text) {
  return text.replace(IMPORT_RE, "$1$2$3");
}

const hash = crypto.createHash("sha256");
for (const file of versionedFiles) {
  let content = fs.readFileSync(file, "utf8");
  if (file.endsWith(".js") && file.startsWith(jsDir)) {
    content = stripVersionQueries(content);
  }
  hash.update(path.relative(pub, file));
  hash.update("\0");
  hash.update(content);
  hash.update("\0");
}
const version = hash.digest("hex").slice(0, 10);

let importChanges = 0;
for (const f of jsFiles) {
  const p = path.join(jsDir, f);
  const src = fs.readFileSync(p, "utf8");
  const out = src.replace(IMPORT_RE, (m, pre, spec, post) => {
    importChanges += 1;
    return `${pre}${spec}?v=${version}${post}`;
  });
  if (out !== src) fs.writeFileSync(p, out);
}

const htmlPath = path.join(pub, "index.html");
let html = fs.readFileSync(htmlPath, "utf8");
let htmlChanges = 0;
const htmlRefs = [
  [/href="\/css\/style\.css(?:\?v=[0-9a-f]+)?"/g, `href="/css/style.css?v=${version}"`],
  [/src="\/js\/main\.js(?:\?v=[0-9a-f]+)?"/g, `src="/js/main.js?v=${version}"`],
  [/href="\/vendor\/leaflet\/leaflet\.css(?:\?v=[0-9a-f]+)?"/g, `href="/vendor/leaflet/leaflet.css?v=${version}"`],
  [/src="\/vendor\/leaflet\/leaflet\.js(?:\?v=[0-9a-f]+)?"/g, `src="/vendor/leaflet/leaflet.js?v=${version}"`],
];
for (const [re, replacement] of htmlRefs) {
  html = html.replace(re, () => {
    htmlChanges += 1;
    return replacement;
  });
}
const footerRe = /(<footer\b[^>]*\bdata-app-version=")[^"]*("[\s\S]*?<span id="app-version"[^>]*>)[^<]*(<\/span>)/;
if (footerRe.test(html)) {
  html = html.replace(footerRe, `$1${APP_VERSION}$2${APP_VERSION}$3`);
  htmlChanges += 1;
}
fs.writeFileSync(htmlPath, html);

console.log(`stamped ${path.relative(root, pub)} with v=${version}: ${importChanges} import(s), ${htmlChanges} HTML ref(s)`);

const versionModule = path.join(jsDir, "version.js");
fs.writeFileSync(versionModule, `// 由 scripts/stamp-assets.mjs 自动生成，请勿手改\nexport const APP_VERSION = ${JSON.stringify(APP_VERSION)};\n`);
