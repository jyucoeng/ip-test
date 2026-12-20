/**
 * 全球主流网站连通性与 10 点延迟波动检测（首页 6 站快览 + 60 站 4 大分区 + 自定义站点 + 持续采样）
 * - 首页快览 (6 站)：字节 / 淘宝 / 微信 / GitHub / Cloudflare / YouTube
 * - 分区全量测速 (60 站)：中国大陆 (12) / 日本 (8) / 美国 (24) / 全球与开发 (16)
 * - 支持最多 8 个自定义域名（localStorage 持久化）与每站最多 10 点历史波动点阵
 */

import { fetchWithTimeout, median, sleep } from "./utils.js?v=e4607d8103";

const CUSTOM_SITES_KEY = "ip-test-custom-sites";
const MAX_CUSTOM_SITES = 8;
const MAX_HISTORY_POINTS = 10;
const DOMAIN_RE = /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$/;

export const HOME_QUICK_SITES = [
	{ id: "hq-bytedance", icon: "bytedance", name: "字节", nameEn: "ByteDance", domain: "lf3-static.bytednsdoc.com", path: "/obj/eden-cn/favicon.ico", region: "CN" },
	{ id: "hq-taobao", icon: "taobao", name: "淘宝", nameEn: "Taobao", domain: "www.taobao.com", path: "/favicon.ico", region: "CN" },
	{ id: "hq-wechat", icon: "wechat", name: "微信", nameEn: "WeChat", domain: "res.wx.qq.com", path: "/a/wx_fed/assets/res/NTI4MWU5.ico", region: "CN" },
	{ id: "hq-github", icon: "github", name: "GitHub", nameEn: "GitHub", domain: "github.com", path: "/favicon.ico", region: "Global" },
	{ id: "hq-cloudflare", icon: "cloudflare", name: "Cloudflare", nameEn: "Cloudflare", domain: "1.1.1.1", path: "/cdn-cgi/trace", region: "Global" },
	{ id: "hq-youtube", icon: "youtube", name: "YouTube", nameEn: "YouTube", domain: "www.youtube.com", path: "/generate_204", region: "Global" },
];

export const BUILTIN_PROBE_GROUPS = [
	{
		id: "cn",
		titleKey: "groupCn",
		title: "中国大陆",
		items: [
			{ id: "cn-bytedance", icon: "bytedance", name: "字节跳动", nameEn: "ByteDance", domain: "lf3-static.bytednsdoc.com", path: "/obj/eden-cn/favicon.ico" },
			{ id: "cn-taobao", icon: "taobao", name: "淘宝", nameEn: "Taobao", domain: "www.taobao.com", path: "/favicon.ico" },
			{ id: "cn-wechat", icon: "wechat", name: "微信", nameEn: "WeChat", domain: "res.wx.qq.com", path: "/a/wx_fed/assets/res/NTI4MWU5.ico" },
			{ id: "cn-deepseek", icon: "deepseek", name: "DeepSeek", nameEn: "DeepSeek", domain: "www.deepseek.com", path: "/favicon.ico" },
			{ id: "cn-feishu", icon: "feishu", name: "飞书", nameEn: "Feishu", domain: "www.feishu.cn", path: "/favicon.ico" },
			{ id: "cn-bilibili", icon: "bilibili", name: "Bilibili", nameEn: "Bilibili", domain: "www.bilibili.com", path: "/favicon.ico" },
			{ id: "cn-baidu", icon: "baidu", name: "百度", nameEn: "Baidu", domain: "www.baidu.com", path: "/favicon.ico" },
			{ id: "cn-jd", icon: "jd", name: "京东", nameEn: "JD.com", domain: "www.jd.com", path: "/favicon.ico" },
			{ id: "cn-xhs", icon: "xiaohongshu", name: "小红书", nameEn: "Xiaohongshu", domain: "www.xiaohongshu.com", path: "/favicon.ico" },
			{ id: "cn-weibo", icon: "weibo", name: "微博", nameEn: "Weibo", domain: "weibo.com", path: "/favicon.ico" },
			{ id: "cn-qq", icon: "qq", name: "腾讯网", nameEn: "QQ.com", domain: "www.qq.com", path: "/favicon.ico" },
			{ id: "cn-xiaomi", icon: "xiaomi", name: "小米", nameEn: "Xiaomi", domain: "www.mi.com", path: "/favicon.ico" },
		],
	},
	{
		id: "jp",
		titleKey: "groupJp",
		title: "日本",
		items: [
			{ id: "jp-yahoo", icon: "yahoo", name: "Yahoo JP", nameEn: "Yahoo JP", domain: "www.yahoo.co.jp", path: "/favicon.ico" },
			{ id: "jp-sony", icon: "sony", name: "Sony JP", nameEn: "Sony JP", domain: "www.sony.jp", path: "/favicon.ico" },
			{ id: "jp-nintendo", icon: "nintendo", name: "Nintendo JP", nameEn: "Nintendo JP", domain: "www.nintendo.co.jp", path: "/favicon.ico" },
			{ id: "jp-line", icon: "line", name: "LINE", nameEn: "LINE", domain: "line.me", path: "/favicon.ico" },
			{ id: "jp-softbank", icon: "softbank", name: "SoftBank", nameEn: "SoftBank", domain: "www.softbank.jp", path: "/favicon.ico" },
			{ id: "jp-pixiv", icon: "pixiv", name: "Pixiv", nameEn: "Pixiv", domain: "www.pixiv.net", path: "/favicon.ico" },
			{ id: "jp-rakuten", icon: "rakuten", name: "Rakuten", nameEn: "Rakuten", domain: "www.rakuten.co.jp", path: "/favicon.ico" },
			{ id: "jp-crunchyroll", icon: "crunchyroll", name: "Crunchyroll", nameEn: "Crunchyroll", domain: "crunchyroll.com", path: "/cdn-cgi/trace" },
		],
	},
	{
		id: "us",
		titleKey: "groupUs",
		title: "美国与北美",
		items: [
			{ id: "us-apple", icon: "apple", name: "Apple", nameEn: "Apple", domain: "www.apple.com", path: "/favicon.ico" },
			{ id: "us-google", icon: "google", name: "Google", nameEn: "Google", domain: "www.google.com", path: "/generate_204" },
			{ id: "us-youtube", icon: "youtube", name: "YouTube", nameEn: "YouTube", domain: "www.youtube.com", path: "/generate_204" },
			{ id: "us-github", icon: "github", name: "GitHub", nameEn: "GitHub", domain: "github.com", path: "/favicon.ico" },
			{ id: "us-chatgpt", icon: "chatgpt", name: "ChatGPT", nameEn: "ChatGPT", domain: "chatgpt.com", path: "/cdn-cgi/trace" },
			{ id: "us-claude", icon: "claude", name: "Claude", nameEn: "Claude", domain: "claude.ai", path: "/cdn-cgi/trace" },
			{ id: "us-gemini", icon: "gemini", name: "AI Studio", nameEn: "AI Studio", domain: "generativelanguage.googleapis.com", path: "/generate_204" },
			{ id: "us-grok", icon: "grok", name: "Grok", nameEn: "Grok", domain: "grok.com", path: "/cdn-cgi/trace" },
			{ id: "us-instagram", icon: "instagram", name: "Instagram", nameEn: "Instagram", domain: "www.instagram.com", path: "/favicon.ico" },
			{ id: "us-facebook", icon: "facebook", name: "Facebook", nameEn: "Facebook", domain: "www.facebook.com", path: "/favicon.ico" },
			{ id: "us-whatsapp", icon: "whatsapp", name: "WhatsApp", nameEn: "WhatsApp", domain: "static.whatsapp.net", path: "/rsrc.php/y1/r/FJbTMJqMap7.svg" },
			{ id: "us-discord", icon: "discord", name: "Discord", nameEn: "Discord", domain: "gateway.discord.gg", path: "/cdn-cgi/trace" },
			{ id: "us-x", icon: "x", name: "X / Twitter", nameEn: "X / Twitter", domain: "abs.twimg.com", path: "/favicons/twitter.3.ico" },
			{ id: "us-reddit", icon: "reddit", name: "Reddit", nameEn: "Reddit", domain: "www.reddit.com", path: "/favicon.ico" },
			{ id: "us-amazon", icon: "amazon", name: "Amazon", nameEn: "Amazon", domain: "www.amazon.com", path: "/favicon.ico" },
			{ id: "us-paypal", icon: "paypal", name: "PayPal", nameEn: "PayPal", domain: "www.paypalobjects.com", path: "/favicon.ico" },
			{ id: "us-cloudflare", icon: "cloudflare", name: "Cloudflare", nameEn: "Cloudflare", domain: "1.1.1.1", path: "/cdn-cgi/trace" },
			{ id: "us-bing", icon: "bing", name: "Bing", nameEn: "Bing", domain: "www.bing.com", path: "/favicon.ico" },
			{ id: "us-steam", icon: "steam", name: "Steam", nameEn: "Steam", domain: "store.steampowered.com", path: "/favicon.ico" },
			{ id: "us-xbox", icon: "xbox", name: "Xbox", nameEn: "Xbox", domain: "www.xbox.com", path: "/favicon.ico" },
			{ id: "us-netflix", icon: "netflix", name: "Netflix", nameEn: "Netflix", domain: "assets.nflxext.com", path: "/ffe/siteui/common/icons/nficon2016.ico" },
			{ id: "us-disney", icon: "disneyplus", name: "Disney+", nameEn: "Disney+", domain: "www.disneyplus.com", path: "/favicon.ico" },
			{ id: "us-zoom", icon: "zoom", name: "Zoom", nameEn: "Zoom", domain: "st1.zoom.us", path: "/cdn-cgi/trace" },
			{ id: "us-twitch", icon: "twitch", name: "Twitch", nameEn: "Twitch", domain: "www.twitch.tv", path: "/favicon.ico" },
		],
	},
	{
		id: "global",
		titleKey: "groupGlobal",
		title: "全球与开发",
		items: [
			{ id: "gl-tiktok", icon: "tiktok", name: "TikTok", nameEn: "TikTok", domain: "www.tiktok.com", path: "/favicon.ico" },
			{ id: "gl-spotify", icon: "spotify", name: "Spotify", nameEn: "Spotify", domain: "open.spotify.com", path: "/favicon.ico" },
			{ id: "gl-npm", icon: "npm", name: "npm", nameEn: "npm", domain: "registry.npmjs.org", path: "/cdn-cgi/trace" },
			{ id: "gl-jsdelivr", icon: "jsdelivr", name: "jsDelivr", nameEn: "jsDelivr", domain: "cdn.jsdelivr.net", path: "/favicon.ico" },
			{ id: "gl-deepl", icon: "deepl", name: "DeepL", nameEn: "DeepL", domain: "deepl.com", path: "/cdn-cgi/trace" },
			{ id: "gl-bbc", icon: "bbc", name: "BBC", nameEn: "BBC", domain: "www.bbc.com", path: "/favicon.ico" },
			{ id: "gl-shopee", icon: "shopee", name: "Shopee", nameEn: "Shopee", domain: "shopee.sg", path: "/favicon.ico" },
			{ id: "gl-booking", icon: "booking", name: "Booking", nameEn: "Booking", domain: "www.booking.com", path: "/favicon.ico" },
			{ id: "gl-wikipedia", icon: "wikipedia", name: "Wikipedia", nameEn: "Wikipedia", domain: "www.wikipedia.org", path: "/static/favicon/wikipedia.ico" },
			{ id: "gl-naver", icon: "naver", name: "Naver", nameEn: "Naver", domain: "www.naver.com", path: "/favicon.ico" },
			{ id: "gl-mistral", icon: "mistral", name: "Mistral AI", nameEn: "Mistral AI", domain: "mistral.ai", path: "/cdn-cgi/trace" },
			{ id: "gl-perplexity", icon: "perplexity", name: "Perplexity", nameEn: "Perplexity", domain: "www.perplexity.ai", path: "/cdn-cgi/trace" },
			{ id: "gl-notion", icon: "notion", name: "Notion", nameEn: "Notion", domain: "notion.so", path: "/cdn-cgi/trace" },
			{ id: "gl-gitlab", icon: "gitlab", name: "GitLab", nameEn: "GitLab", domain: "gitlab.com", path: "/cdn-cgi/trace" },
			{ id: "gl-vercel", icon: "vercel", name: "Vercel", nameEn: "Vercel", domain: "vercel.com", path: "/favicon.ico" },
			{ id: "gl-telegram", icon: "telegram", name: "Telegram", nameEn: "Telegram", domain: "web.telegram.org", path: "/favicon.ico" },
		],
	},
];

export const PROBE_GROUPS = BUILTIN_PROBE_GROUPS;

export function normalizeCustomDomain(raw) {
	let s = String(raw || "").trim().toLowerCase();
	s = s.replace(/^https?:\/\//i, "").split("/")[0].split(":")[0].trim();
	if (!s || s.length > 120 || !DOMAIN_RE.test(s)) return "";
	return s;
}

export function loadCustomSites() {
	try {
		const raw = localStorage.getItem(CUSTOM_SITES_KEY);
		if (!raw) return [];
		const list = JSON.parse(raw);
		if (!Array.isArray(list)) return [];
		return list
			.filter((item) => item && typeof item.domain === "string" && DOMAIN_RE.test(item.domain))
			.slice(0, MAX_CUSTOM_SITES)
			.map((item) => ({
				id: item.id || `custom-${item.domain.replace(/[^a-z0-9]/g, "-")}`,
				icon: "",
				name: item.name || item.domain,
				nameEn: item.name || item.domain,
				domain: item.domain,
				path: item.path || "/favicon.ico",
				isCustom: true,
			}));
	} catch {
		return [];
	}
}

function saveCustomSites(sites) {
	try {
		localStorage.setItem(CUSTOM_SITES_KEY, JSON.stringify(sites));
	} catch {
		// 忽略隐私模式异常
	}
}

export function addCustomSite(rawInput) {
	const domain = normalizeCustomDomain(rawInput);
	if (!domain) return { ok: false, reason: "invalid" };

	const existing = loadCustomSites();
	if (existing.length >= MAX_CUSTOM_SITES) return { ok: false, reason: "limit" };
	if (existing.some((s) => s.domain === domain)) return { ok: false, reason: "exists" };

	const newItem = {
		id: `custom-${domain.replace(/[^a-z0-9]/g, "-")}`,
		icon: "",
		name: domain,
		nameEn: domain,
		domain,
		path: "/favicon.ico",
		isCustom: true,
	};
	const next = [...existing, newItem];
	saveCustomSites(next);
	return { ok: true, item: newItem, list: next };
}

export function removeCustomSite(id) {
	const existing = loadCustomSites();
	const next = existing.filter((s) => s.id !== id);
	saveCustomSites(next);
	return next;
}

export function getAllProbeGroups() {
	const custom = loadCustomSites();
	if (!custom.length) return BUILTIN_PROBE_GROUPS;
	return [
		...BUILTIN_PROBE_GROUPS,
		{
			id: "custom",
			titleKey: "groupCustom",
			title: "自定义站点",
			isCustom: true,
			items: custom,
		},
	];
}

export function getAllProbeItems() {
	return getAllProbeGroups().flatMap((g) =>
		g.items.map((item) => ({ ...item, groupId: g.id, groupTitle: g.title })),
	);
}

async function singlePing(item, timeout = 2800) {
	const sep = item.path.includes("?") ? "&" : "?";
	const url = `https://${item.domain}${item.path}${sep}_t=${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
	const start = performance.now();
	await fetchWithTimeout(
		url,
		{
			method: "HEAD",
			mode: "no-cors",
			cache: "no-store",
			referrerPolicy: "no-referrer",
			credentials: "omit",
		},
		timeout,
	);
	return Math.max(1, Math.round(performance.now() - start));
}

/**
 * 探测单个站点：首包测试 + 连通后快速采样共 4 轮生成初期波动点阵
 */
export async function probeSingleSite(item, existingHistory = []) {
	let first = null;
	try {
		first = await singlePing(item, 2800);
	} catch {
		await sleep(100);
		try {
			first = await singlePing(item, 2200);
		} catch {
			const nextHist = [...existingHistory, null].slice(-MAX_HISTORY_POINTS);
			return { ok: false, latency: null, jitter: null, history: nextHist };
		}
	}

	const valid = [first];
	const nextHist = [...existingHistory, first];
	for (let i = 0; i < 3; i += 1) {
		await sleep(60);
		try {
			const ms = await singlePing(item, 2200);
			valid.push(ms);
			nextHist.push(ms);
		} catch {
			nextHist.push(null);
		}
	}

	const trimmed = nextHist.slice(-MAX_HISTORY_POINTS);
	const jitter = valid.length > 1 ? Math.max(...valid) - Math.min(...valid) : 0;

	return {
		ok: true,
		latency: median(valid),
		jitter,
		history: trimmed,
	};
}

/**
 * 追加单次采样点（用于持续监测模式与首页快览滚动刷新）
 */
export async function sampleSiteOnce(item, existingResult) {
	const prevHist = Array.isArray(existingResult?.history) ? existingResult.history : [];
	let ms = null;
	try {
		ms = await singlePing(item, 2500);
	} catch {
		ms = null;
	}
	const nextHist = [...prevHist, ms].slice(-MAX_HISTORY_POINTS);
	const valid = nextHist.filter((v) => typeof v === "number");
	if (!valid.length) {
		return { ok: false, latency: null, jitter: null, history: nextHist };
	}
	return {
		ok: ms !== null || Boolean(existingResult?.ok),
		latency: median(valid),
		jitter: valid.length > 1 ? Math.max(...valid) - Math.min(...valid) : 0,
		history: nextHist,
	};
}

export async function runProbeQueue(items, onUpdate, concurrency = 10) {
	const queue = [...items];
	const workers = Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, async () => {
		while (queue.length > 0) {
			const item = queue.shift();
			if (!item) break;
			const result = await probeSingleSite(item);
			onUpdate?.(item, result);
		}
	});
	await Promise.all(workers);
}

export async function runHomeQuickProbes(onUpdate) {
	await runProbeQueue(HOME_QUICK_SITES, onUpdate, 6);
}

export async function runProbeGroup(groupId, onUpdate, concurrency = 8) {
	const group = getAllProbeGroups().find((g) => g.id === groupId);
	if (!group) return;
	await runProbeQueue(group.items, onUpdate, concurrency);
}

export async function runAllProbes(onUpdate, concurrency = 10) {
	await runProbeQueue(getAllProbeItems(), onUpdate, concurrency);
}
