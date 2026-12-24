/**
 * 全站站点与云服务品牌 SVG 图标渲染工具
 * 全部图标本地托管于 /site-icons/<key>.svg，零第三方外链失败风险；
 * 对用户自定义域名则自动按哈希生成彩色首字母徽标。
 */

import { escapeHtml } from "./utils.js?v=de8218e1ba";

const AVAILABLE_ICON_KEYS = new Set([
	"cloudflare",
	"qualcomm",
	"netease",
	"bytedance",
	"taobao",
	"wechat",
	"deepseek",
	"feishu",
	"bilibili",
	"baidu",
	"jd",
	"xiaohongshu",
	"weibo",
	"qq",
	"xiaomi",
	"chatgpt",
	"openai",
	"sora",
	"claude",
	"anthropic",
	"grok",
	"perplexity",
	"mistral",
	"poe",
	"gemini",
	"cursor",
	"huggingface",
	"x",
	"discord",
	"signal",
	"medium",
	"quora",
	"reddit",
	"instagram",
	"facebook",
	"whatsapp",
	"telegram",
	"tiktok",
	"twitch",
	"youtube",
	"netflix",
	"disneyplus",
	"spotify",
	"crunchyroll",
	"yahoo",
	"sony",
	"nintendo",
	"line",
	"softbank",
	"pixiv",
	"rakuten",
	"apple",
	"google",
	"amazon",
	"paypal",
	"bing",
	"steam",
	"xbox",
	"bbc",
	"shopee",
	"booking",
	"wikipedia",
	"naver",
	"okx",
	"binance",
	"coinbase",
	"crypto",
	"notion",
	"deepl",
	"wise",
	"shopify",
	"godaddy",
	"producthunt",
	"zoom",
	"gitlab",
	"github",
	"npm",
	"nodejs",
	"jsdelivr",
	"unpkg",
	"kali",
	"pypi",
	"docker",
	"vercel",
	"digitalocean",
	"supabase",
	"netlify",
	"linear",
	"postman",
	"atlassian",
	"twilio",
	"sendgrid",
	"dropbox",
	"figma",
	"gcp",
	"oracle",
]);

const FALLBACK_PALETTE = [
	"#4e6b2d",
	"#35689b",
	"#b26036",
	"#6f539e",
	"#227f72",
	"#a24d5c",
];

function hashString(str) {
	let h = 2166136261;
	for (let i = 0; i < str.length; i += 1) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

/**
 * 渲染固定尺寸品牌图标或首字母兜底徽标
 */
export function renderSiteIcon(iconKey, label = "", sizeClass = "") {
	const cleanKey = String(iconKey || "")
		.trim()
		.toLowerCase();
	const extraClass = sizeClass ? ` ${escapeHtml(sizeClass)}` : "";

	if (cleanKey && AVAILABLE_ICON_KEYS.has(cleanKey)) {
		return `<span class="site-icon-wrap${extraClass}" aria-hidden="true"><img class="site-icon" src="/site-icons/${escapeHtml(cleanKey)}.svg" alt="" width="20" height="20" /></span>`;
	}

	const text = String(label || cleanKey || "?")
		.trim()
		.replace(/^https?:\/\//i, "")
		.replace(/^www\./i, "");
	const letter = (text[0] || "?").toUpperCase();
	const bg = FALLBACK_PALETTE[hashString(text) % FALLBACK_PALETTE.length];

	return `<span class="site-icon-wrap site-icon-fallback${extraClass}" style="--fallback-bg:${bg}" aria-hidden="true">${escapeHtml(letter)}</span>`;
}
