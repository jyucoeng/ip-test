/**
 * 36 站真实 IP 分流透视引擎（带品牌图标与回退探针）
 * 直接从用户浏览器并发请求 36 个主流站的 /cdn-cgi/trace（均实测支持 CORS），
 * 获取本机代理分流规则下各网站真实看到的出口 IP、CF 机房 Colo、协议与耗时，
 * 并去重汇总后通过同源 /api/geoip-batch 一次补全归属地与 ASN。
 */

import { getLang, inferCountryCode } from "./i18n.js?v=60f78a0c53";
import { fetchWithTimeout } from "./utils.js?v=60f78a0c53";

export const SPLIT_GROUPS = [
	{ id: "all", labelZh: "全部站点", labelEn: "All" },
	{ id: "domestic", labelZh: "国内对照", labelEn: "China" },
	{ id: "ai", labelZh: "AI 服务", labelEn: "AI" },
	{ id: "social", labelZh: "社媒社区", labelEn: "Social" },
	{ id: "crypto", labelZh: "加密金融", labelEn: "Crypto" },
	{ id: "tools", labelZh: "工具与开发", labelEn: "Dev & Tools" },
];

export const SPLIT_SITES = [
	// 国内对照 (2 CF 国内站)
	{ id: "cf-cn", category: "domestic", icon: "cloudflare", name: "Cloudflare 中国", nameEn: "Cloudflare CN", domain: "www.cloudflare-cn.com" },
	{ id: "qualcomm-cn", category: "domestic", icon: "qualcomm", name: "高通中国 (支持 v6)", nameEn: "Qualcomm CN (v6)", domain: "www.qualcomm.cn" },

	// AI 服务 (9)
	{ id: "chatgpt", category: "ai", icon: "chatgpt", name: "ChatGPT", nameEn: "ChatGPT", domain: "chatgpt.com", fallbacks: ["ab.chatgpt.com"] },
	{ id: "openai", category: "ai", icon: "openai", name: "OpenAI", nameEn: "OpenAI", domain: "openai.com" },
	{ id: "sora", category: "ai", icon: "sora", name: "Sora", nameEn: "Sora", domain: "sora.com" },
	{ id: "claude", category: "ai", icon: "claude", name: "Claude", nameEn: "Claude", domain: "claude.ai" },
	{ id: "anthropic", category: "ai", icon: "anthropic", name: "Anthropic", nameEn: "Anthropic", domain: "anthropic.com", fallbacks: ["docs.anthropic.com", "console.anthropic.com"] },
	{ id: "grok", category: "ai", icon: "grok", name: "Grok", nameEn: "Grok", domain: "grok.com", fallbacks: ["x.ai"] },
	{ id: "perplexity", category: "ai", icon: "perplexity", name: "Perplexity", nameEn: "Perplexity", domain: "www.perplexity.ai" },
	{ id: "mistral", category: "ai", icon: "mistral", name: "Mistral AI", nameEn: "Mistral AI", domain: "mistral.ai" },
	{ id: "poe", category: "ai", icon: "poe", name: "Poe", nameEn: "Poe", domain: "poe.com" },

	// 社媒与影音 (6)
	{ id: "x", category: "social", icon: "x", name: "X / Twitter", nameEn: "X / Twitter", domain: "x.com" },
	{ id: "discord", category: "social", icon: "discord", name: "Discord", nameEn: "Discord", domain: "gateway.discord.gg" },
	{ id: "signal", category: "social", icon: "signal", name: "Signal", nameEn: "Signal", domain: "signal.org" },
	{ id: "medium", category: "social", icon: "medium", name: "Medium", nameEn: "Medium", domain: "medium.com" },
	{ id: "quora", category: "social", icon: "quora", name: "Quora", nameEn: "Quora", domain: "quora.com" },
	{ id: "crunchyroll", category: "social", icon: "crunchyroll", name: "Crunchyroll", nameEn: "Crunchyroll", domain: "crunchyroll.com" },

	// 加密与跨境金融 (5)
	{ id: "okx", category: "crypto", icon: "okx", name: "OKX", nameEn: "OKX", domain: "www.okx.com" },
	{ id: "binance", category: "crypto", icon: "binance", name: "Binance", nameEn: "Binance", domain: "www.binance.info" },
	{ id: "coinbase", category: "crypto", icon: "coinbase", name: "Coinbase", nameEn: "Coinbase", domain: "coinbase.com" },
	{ id: "crypto", category: "crypto", icon: "crypto", name: "Crypto.com", nameEn: "Crypto.com", domain: "crypto.com" },
	{ id: "wise", category: "crypto", icon: "wise", name: "Wise", nameEn: "Wise", domain: "wise.com" },

	// 工具与静态开发 (14)
	{ id: "notion", category: "tools", icon: "notion", name: "Notion", nameEn: "Notion", domain: "notion.so" },
	{ id: "deepl", category: "tools", icon: "deepl", name: "DeepL", nameEn: "DeepL", domain: "deepl.com" },
	{ id: "zoom", category: "tools", icon: "zoom", name: "Zoom", nameEn: "Zoom", domain: "st1.zoom.us" },
	{ id: "shopify", category: "tools", icon: "shopify", name: "Shopify", nameEn: "Shopify", domain: "shopify.com" },
	{ id: "godaddy", category: "tools", icon: "godaddy", name: "GoDaddy", nameEn: "GoDaddy", domain: "godaddy.com" },
	{ id: "producthunt", category: "tools", icon: "producthunt", name: "Product Hunt", nameEn: "Product Hunt", domain: "producthunt.com" },
	{ id: "gitlab", category: "tools", icon: "gitlab", name: "GitLab", nameEn: "GitLab", domain: "gitlab.com" },
	{ id: "npmjs", category: "tools", icon: "npm", name: "npm Registry", nameEn: "npm Registry", domain: "registry.npmjs.org" },
	{ id: "nodejs", category: "tools", icon: "nodejs", name: "Node.js", nameEn: "Node.js", domain: "nodejs.org" },
	{ id: "kali", category: "tools", icon: "kali", name: "Kali Linux", nameEn: "Kali Linux", domain: "kali.download" },
	{ id: "unpkg", category: "tools", icon: "unpkg", name: "UNPKG CDN", nameEn: "UNPKG CDN", domain: "unpkg.com" },
	{ id: "cdnjs", category: "tools", icon: "cloudflare", name: "Cloudflare cdnjs", nameEn: "Cloudflare cdnjs", domain: "cdnjs.cloudflare.com" },
	{ id: "cloudflare-home", category: "tools", icon: "cloudflare", name: "Cloudflare 官网", nameEn: "Cloudflare Home", domain: "www.cloudflare.com" },
	{ id: "cloudflare-workers", category: "tools", icon: "cloudflare", name: "CF Workers", nameEn: "CF Workers", domain: "workers.cloudflare.com" },
];

export function parseTraceText(text) {
	const map = {};
	for (const line of String(text || "").split("\n")) {
		const idx = line.indexOf("=");
		if (idx > 0) {
			map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
		}
	}
	return map;
}

async function probeSingleTraceSite(site, signal) {
	const candidates = [site.domain, ...(site.fallbacks || [])];
	let lastStatus = 0;
	let lastErr = null;

	for (const host of candidates) {
		if (signal?.aborted) {
			throw new DOMException("Aborted", "AbortError");
		}
		const start = performance.now();
		try {
			// no-cors 仅用于判定是否可达；成功时响应体不透明，故仍用 cors 读取 trace 内容。
			// 先用 no-cors 探测可避免不支持 /cdn-cgi/trace 的站点在控制台刷 404。
			const ping = await fetchWithTimeout(
				`https://${host}/cdn-cgi/trace`,
				{ method: "HEAD", mode: "no-cors", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3200,
			);
			if (!ping.ok && ping.type !== "opaque") {
				lastStatus = ping.status;
				continue;
			}
			const res = await fetchWithTimeout(
				`https://${host}/cdn-cgi/trace`,
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4200,
			);
			if (!res.ok) {
				lastStatus = res.status;
				continue;
			}
			const parsed = parseTraceText(await res.text());
			if (!parsed.ip) {
				lastErr = new Error("No IP in trace");
				continue;
			}
			return {
				ok: true,
				host,
				ip: parsed.ip,
				colo: parsed.colo || "-",
				loc: parsed.loc || "",
				http: parsed.http || "-",
				tls: parsed.tls || "-",
				kex: parsed.kex || "",
				sni: parsed.sni || "",
				warp: parsed.warp || "off",
				rtt: Math.round(performance.now() - start),
			};
		} catch (err) {
			if (signal?.aborted || err?.name === "AbortError") throw err;
			lastErr = err;
		}
	}

	const finalErr = new Error(lastStatus ? `HTTP ${lastStatus}` : (lastErr?.message || "timeout"));
	if (lastStatus) finalErr.status = lastStatus;
	throw finalErr;
}

/**
 * 批量查询去重 IP 的 GeoIP 归属地与 ASN
 */
export async function fetchGeoBatch(ips) {
	const unique = [...new Set(ips.filter(Boolean))].slice(0, 15);
	if (!unique.length) return {};
	try {
		const lang = getLang() === "en" ? "en" : "zh";
		const res = await fetchWithTimeout(
			`/api/geoip-batch?ips=${encodeURIComponent(unique.join(","))}&lang=${lang}`,
			{ cache: "no-store" },
			6500,
		);
		if (!res.ok) return {};
		const json = await res.json();
		return json?.ok && json.results ? json.results : {};
	} catch {
		return {};
	}
}

/**
 * 并发探测全部 36 站分流，完成后自动批量补全 GeoIP
 */
export async function runSplitMatrixChecks({ onRowUpdate, onBatchGeoReady, signal }) {
	const queue = [...SPLIT_SITES];
	const rowResults = new Map();

	const worker = async () => {
		while (queue.length > 0) {
			if (signal?.aborted) break;
			const site = queue.shift();
			if (!site) break;
			try {
				const data = await probeSingleTraceSite(site, signal);
				rowResults.set(site.id, data);
				onRowUpdate?.(site, data);
			} catch (err) {
				if (signal?.aborted) break;
				const fail = {
					ok: false,
					ip: "",
					colo: "-",
					loc: "",
					rtt: null,
					error: err?.status ? `HTTP ${err.status}` : "timeout",
				};
				rowResults.set(site.id, fail);
				onRowUpdate?.(site, fail);
			}
		}
	};

	const concurrency = 9;
	await Promise.all(Array.from({ length: concurrency }, worker));

	if (signal?.aborted) return { rowResults, geoMap: {} };

	const discoveredIps = Array.from(rowResults.values())
		.filter((r) => r.ok && r.ip)
		.map((r) => r.ip);

	const geoMap = await fetchGeoBatch(discoveredIps);

	for (const ip of discoveredIps) {
		if (geoMap[ip] && !geoMap[ip].countryCode) {
			geoMap[ip].countryCode = inferCountryCode("", geoMap[ip].location);
		}
	}

	onBatchGeoReady?.(geoMap, rowResults);
	return { rowResults, geoMap };
}
