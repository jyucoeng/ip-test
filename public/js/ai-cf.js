/**
 * AI 环境防风控自检 + AI 支持地区校对 + Cloudflare 8 级调度对比 + 浏览器直连边缘测速 + 25 服务状态大盘 + 本地历史记录
 */

import { parseTraceText } from "./split-matrix.js?v=c58f81cc49";
import { fetchWithTimeout, median } from "./utils.js?v=c58f81cc49";

function fnv1aHashHex(str) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < str.length; i += 1) {
		hash ^= str.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
}

function detectSimpleBrowser() {
	const ua = navigator.userAgent || "";
	if (/Edg\//.test(ua)) return "Edge";
	if (/OPR\//.test(ua)) return "Opera";
	if (/Firefox\//.test(ua)) return "Firefox";
	if (/Chrome\//.test(ua)) return "Chrome";
	if (/Safari\//.test(ua)) return "Safari";
	return "Browser";
}

function detectSimpleOs() {
	const ua = navigator.userAgent || "";
	if (/Windows NT/.test(ua)) return "Windows";
	if (/Mac OS X/.test(ua)) return "macOS";
	if (/Android/.test(ua)) return "Android";
	if (/iPhone|iPad/.test(ua)) return "iOS";
	if (/Linux/.test(ua)) return "Linux";
	return navigator.platform || "Unknown OS";
}

/**
 * 采集浏览器环境、Canvas/WebGL 指纹与本地时区语言
 */
export function collectBrowserFingerprint() {
	const resolved = Intl.DateTimeFormat().resolvedOptions();
	const timeZone = resolved.timeZone || "Unknown";
	const offsetMin = -new Date().getTimezoneOffset();
	const sign = offsetMin >= 0 ? "+" : "-";
	const absH = String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, "0");
	const absM = String(Math.abs(offsetMin) % 60).padStart(2, "0");
	const utcOffset = `UTC${sign}${absH}:${absM}`;

	const rawLanguages = Array.isArray(navigator.languages) && navigator.languages.length
		? [...navigator.languages]
		: navigator.language
			? [navigator.language]
			: [];
	const languages = rawLanguages.length ? rawLanguages.slice(0, 3).join(", ") : "Unknown";
	const sysLocale = resolved.locale || "";

	let canvasHash = "-";
	try {
		const canvas = document.createElement("canvas");
		canvas.width = 240;
		canvas.height = 50;
		const ctx = canvas.getContext("2d");
		if (ctx) {
			ctx.textBaseline = "top";
			ctx.font = "14px 'Arial', sans-serif";
			ctx.fillStyle = "#859f3d";
			ctx.fillRect(10, 8, 88, 22);
			ctx.fillStyle = "#1f2937";
			ctx.fillText("Dingdang-IP-Test", 14, 14);
			canvasHash = fnv1aHashHex(canvas.toDataURL());
		}
	} catch {
		canvasHash = "-";
	}

	let webglRenderer = "-";
	let webglHash = "-";
	try {
		const glCanvas = document.createElement("canvas");
		const gl = glCanvas.getContext("webgl") || glCanvas.getContext("experimental-webgl");
		if (gl) {
			const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
			const rawRenderer = debugInfo
				? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
				: gl.getParameter(gl.RENDERER);
			const vendor = debugInfo
				? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL)
				: gl.getParameter(gl.VENDOR);
			webglRenderer = String(rawRenderer || vendor || "-");
			const params = [
				vendor,
				rawRenderer,
				gl.getParameter(gl.VERSION),
				gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
			].join("|");
			webglHash = fnv1aHashHex(params);
		}
	} catch {
		webglRenderer = "-";
	}

	return {
		timeZone,
		utcOffset,
		languages,
		rawLanguages,
		sysLocale,
		os: detectSimpleOs(),
		browser: detectSimpleBrowser(),
		cookieEnabled: Boolean(navigator.cookieEnabled),
		screenRes: typeof screen !== "undefined" ? `${screen.width}×${screen.height}` : "-",
		platform: navigator.platform || "-",
		cores: navigator.hardwareConcurrency || "-",
		memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "-",
		canvasHash,
		webglHash,
		webglRenderer,
	};
}

const CN_TIMEZONES = new Set([
	"Asia/Shanghai",
	"Asia/Chongqing",
	"Asia/Chungking",
	"Asia/Harbin",
	"Asia/Urumqi",
	"Asia/Kashgar",
	"PRC",
]);

const COUNTRY_TZ_PREFIXES = {
	CN: ["Asia/Shanghai", "Asia/Chongqing", "Asia/Chungking", "Asia/Harbin", "Asia/Urumqi", "Asia/Kashgar", "PRC"],
	HK: ["Asia/Hong_Kong"],
	TW: ["Asia/Taipei"],
	MO: ["Asia/Macau", "Asia/Macao"],
	SG: ["Asia/Singapore"],
	MY: ["Asia/Kuala_Lumpur", "Asia/Kuching"],
	PH: ["Asia/Manila"],
	JP: ["Asia/Tokyo"],
	KR: ["Asia/Seoul"],
	TH: ["Asia/Bangkok"],
	VN: ["Asia/Ho_Chi_Minh", "Asia/Saigon"],
	ID: ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Pontianak"],
	IN: ["Asia/Kolkata", "Asia/Calcutta"],
	AE: ["Asia/Dubai"],
	TR: ["Europe/Istanbul", "Asia/Istanbul"],
	US: [
		"America/New_York",
		"America/Chicago",
		"America/Denver",
		"America/Los_Angeles",
		"America/Phoenix",
		"America/Anchorage",
		"America/Adak",
		"America/Juneau",
		"America/Sitka",
		"America/Metlakatla",
		"America/Nome",
		"America/Yakutat",
		"America/Boise",
		"America/Detroit",
		"America/Menominee",
		"America/Indiana/",
		"America/Kentucky/",
		"America/North_Dakota/",
		"Pacific/Honolulu",
		"US/",
	],
	CA: [
		"America/Toronto",
		"America/Vancouver",
		"America/Edmonton",
		"America/Winnipeg",
		"America/Halifax",
		"America/St_Johns",
		"America/Regina",
		"America/Whitehorse",
		"America/Yellowknife",
		"America/Iqaluit",
		"America/Moncton",
		"America/Glace_Bay",
		"America/Goose_Bay",
		"America/Dawson",
		"America/Swift_Current",
		"Canada/",
	],
	GB: ["Europe/London"],
	IE: ["Europe/Dublin"],
	DE: ["Europe/Berlin", "Europe/Busingen"],
	FR: ["Europe/Paris"],
	NL: ["Europe/Amsterdam"],
	CH: ["Europe/Zurich"],
	IT: ["Europe/Rome"],
	ES: ["Europe/Madrid", "Atlantic/Canary", "Africa/Ceuta"],
	SE: ["Europe/Stockholm"],
	PL: ["Europe/Warsaw"],
	AU: ["Australia/"],
	NZ: ["Pacific/Auckland", "Pacific/Chatham"],
};

const COUNTRY_UTC_OFFSETS = {
	CN: [8],
	HK: [8],
	TW: [8],
	MO: [8],
	SG: [8],
	MY: [8],
	PH: [8],
	JP: [9],
	KR: [9],
	TH: [7],
	VN: [7],
	ID: [7, 8, 9],
	IN: [5.5],
	AE: [4],
	RU: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
	TR: [3],
	GB: [0, 1],
	IE: [0, 1],
	DE: [1, 2],
	FR: [1, 2],
	NL: [1, 2],
	CH: [1, 2],
	IT: [1, 2],
	ES: [1, 2],
	SE: [1, 2],
	PL: [1, 2],
	US: [-5, -6, -7, -8, -9, -10],
	CA: [-3.5, -4, -5, -6, -7, -8],
	BR: [-2, -3, -4, -5],
	AU: [8, 9.5, 10, 10.5, 11],
	NZ: [12, 13],
};

function getTzUtcOffsetHours(tz) {
	const name = String(tz || "").trim();
	if (!name || name === "Unknown") return null;
	try {
		const fmt = new Intl.DateTimeFormat("en-US", {
			timeZone: name,
			timeZoneName: "shortOffset",
			hour: "2-digit",
		});
		const part = fmt.formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value || "";
		const m = part.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/i);
		if (m) {
			const h = Number(m[1]);
			const min = Number(m[2] || 0) / 60;
			return h >= 0 ? h + min : h - min;
		}
		if (/^GMT$/i.test(part)) return 0;
	} catch {
		// 忽略无效 IANA 时区名
	}
	return null;
}

export function evaluateAiTimezoneConsistency(countryCode, browserTz) {
	if (!countryCode || !browserTz || browserTz === "Unknown") {
		return { status: "unknown", match: null };
	}
	const cc = countryCode.toUpperCase();
	const tzName = String(browserTz).trim();
	const expected = COUNTRY_TZ_PREFIXES[cc];
	if (expected && expected.some((prefix) => (prefix.endsWith("/") ? tzName.startsWith(prefix) : tzName === prefix))) {
		return { status: "match", match: true, sameOffset: true, countryCode: cc, browserTz: tzName };
	}
	const expectedOffsets = COUNTRY_UTC_OFFSETS[cc];
	const tzOffset = getTzUtcOffsetHours(tzName);
	const sameOffset = Boolean(expectedOffsets && tzOffset !== null && expectedOffsets.some((o) => Math.abs(o - tzOffset) < 0.1));
	if (cc !== "CN" && CN_TIMEZONES.has(tzName)) {
		return { status: "cn_tz", match: false, sameOffset, countryCode: cc, browserTz: tzName, utcOffset: tzOffset };
	}
	if (sameOffset) {
		return { status: "offset_city_diff", match: false, sameOffset: true, countryCode: cc, browserTz: tzName, utcOffset: tzOffset };
	}
	if (!expected && !expectedOffsets) {
		return { status: "unknown", match: null };
	}
	return { status: "mismatch", match: false, sameOffset: false, countryCode: cc, browserTz: tzName, utcOffset: tzOffset };
}

const COUNTRY_EXPECTED_LANGS = {
	US: ["en"],
	GB: ["en"],
	CA: ["en", "fr"],
	AU: ["en"],
	NZ: ["en"],
	IE: ["en"],
	SG: ["en", "zh-hans", "ms", "ta"],
	JP: ["ja"],
	KR: ["ko"],
	TW: ["zh-hant"],
	HK: ["zh-hant", "en"],
	MO: ["zh-hant", "pt", "en"],
	CN: ["zh-hans"],
	DE: ["de"],
	FR: ["fr"],
	NL: ["nl", "en"],
	MY: ["ms", "en", "zh-hans"],
	TH: ["th"],
	VN: ["vi"],
	PH: ["en", "tl", "fil"],
	ID: ["id"],
	IN: ["en", "hi"],
};

/**
 * 统一将语言标签归类：中文仅区分简体 (zh-hans) 与繁体 (zh-hant)，非中文返回主语种代码
 */
export function classifyChineseScript(rawTag) {
	const norm = String(rawTag || "").trim().toLowerCase().replace(/_/g, "-");
	const primary = norm.split("-")[0] || "";
	if (!primary) return "";
	if (primary === "zh") {
		return /\b(tw|hk|mo|hant)\b/i.test(norm) ? "zh-hant" : "zh-hans";
	}
	return primary;
}

export function evaluateAiLanguageConsistency(countryCode, languagesInput) {
	const cc = String(countryCode || "").trim().toUpperCase();
	const rawFirst = String(Array.isArray(languagesInput) ? languagesInput[0] : languagesInput || "")
		.split(",")[0]
		.trim();
	const langKey = classifyChineseScript(rawFirst);
	const primary = langKey.split("-")[0] || "";

	if (!cc || !primary) return { status: "unknown", match: null, primary, langKey };
	const expected = COUNTRY_EXPECTED_LANGS[cc];
	if (!expected) return { status: "unknown", match: null, primary, langKey };

	if (expected.includes(langKey)) {
		return { status: "match", match: true, countryCode: cc, expected, primary, langKey };
	}
	if (primary === "zh" && expected.some((item) => item.startsWith("zh-"))) {
		return { status: "zh_script_diff", match: false, countryCode: cc, expected, primary, langKey };
	}
	return { status: "mismatch", match: false, countryCode: cc, expected, primary, langKey };
}

/**
 * 精准识别是否落入中国大陆本地运营商 DNS（避免将台湾中华电信 Chunghwa / 台湾大哥大 / 美国 T-Mobile 误判为大陆）
 */
export function isMainlandChinaResolver(item, domesticIp = "") {
	if (!item) return false;
	if (domesticIp && item.ip && item.ip === domesticIp) return true;
	const text = `${item.location || ""} ${item.isp || ""} ${item.provider || ""}`;
	if (/Taiwan|Chunghwa|Hong\s*Kong|Macau|Macao|Singapore|T-Mobile|Deutsche\s*Telekom/i.test(text)) {
		return false;
	}
	if (/中国大陆|China\s*(?:Telecom|Unicom|Mobile|TieTong|Broadnet)|Chinanet|CMNET|UNICOM|阿里云|中国电信|中国联通|中国移动/i.test(text)) {
		return true;
	}
	// 仅在没有台湾/香港等前缀修饰时匹配英文 "China"
	return /\bChina\b/i.test(text) && !/Republic of China/i.test(text);
}

const DNS_COUNTRY_PATTERNS = [
	[/\(([A-Z]{2})\)/, null],
	[/\b(US|United States|美国)\b/i, "US"],
	[/\b(SG|Singapore|新加坡)\b/i, "SG"],
	[/\b(TW|Taiwan|台湾)\b/i, "TW"],
	[/\b(JP|Japan|日本)\b/i, "JP"],
	[/\b(KR|South Korea|Korea|韩国)\b/i, "KR"],
	[/\b(HK|Hong Kong|香港)\b/i, "HK"],
	[/\b(MO|Macau|Macao|澳门)\b/i, "MO"],
	[/\b(GB|UK|United Kingdom|英国)\b/i, "GB"],
	[/\b(DE|Germany|德国)\b/i, "DE"],
	[/\b(FR|France|法国)\b/i, "FR"],
	[/\b(NL|Netherlands|荷兰)\b/i, "NL"],
	[/\b(CA|Canada|加拿大)\b/i, "CA"],
	[/\b(AU|Australia|澳大利亚)\b/i, "AU"],
	[/\b(RU|Russia|俄罗斯)\b/i, "RU"],
];

function inferDnsResolverCountry(item) {
	if (!item) return "";
	if (item.countryCode) return String(item.countryCode).toUpperCase();
	const loc = String(item.location || "");
	const codeMatch = loc.match(/\(([A-Z]{2})\)/);
	if (codeMatch) return codeMatch[1];
	for (const [re, code] of DNS_COUNTRY_PATTERNS) {
		if (!code) continue;
		if (re.test(loc)) return code;
	}
	return "";
}

const DNS_CLAUDE_GPT_BLOCKED_CC = new Set(["CN", "HK", "MO", "RU", "BY", "KP", "IR", "SY", "CU", "AF", "VE"]);
const DNS_GEMINI_BLOCKED_CC = new Set(["CN", "RU", "BY", "KP", "IR", "SY", "CU"]);

/**
 * 汇总 DNS 出口、WebRTC 暴露与关联域名分流一致性状态，供三家 AI 检测与页面卡片共用
 */
export function inspectAiLeakState({
	service = "claude",
	aiIp = "",
	aiLocCode = "",
	domesticIp = "",
	domesticV6 = "",
	overseasV4 = "",
	overseasV6 = "",
	dnsItems = [],
	dnsDone = false,
	webrtc = null,
	splitPeers = [],
} = {}) {
	const exitCc = String(aiLocCode || "").trim().toUpperCase();
	const items = Array.isArray(dnsItems) ? dnsItems : [];
	const blockedDnsSet = service === "gemini" ? DNS_GEMINI_BLOCKED_CC : DNS_CLAUDE_GPT_BLOCKED_CC;

	// 1. DNS 解析状态与核心命中项提取
	let dnsStatus = "pending";
	let dnsHighlightItem = null;
	const overDns = items.filter((d) => !d.isDomestic);
	const overCountries = overDns.map((d) => inferDnsResolverCountry(d)).filter(Boolean);
	if (items.length) {
		const cnLeakItem = overDns.find((d) => isMainlandChinaResolver(d, domesticIp));
		const blockedItem = overDns.find((d) => {
			const c = inferDnsResolverCountry(d);
			return c && blockedDnsSet.has(c) && (!exitCc || c !== exitCc);
		});
		const diffOverseasItem = overDns.find((d) => {
			const c = inferDnsResolverCountry(d);
			return c && exitCc && c !== exitCc;
		});
		if (cnLeakItem) {
			dnsStatus = "cn_leak";
			dnsHighlightItem = cnLeakItem;
		} else if (!overDns.length) {
			dnsStatus = "domestic_only";
			dnsHighlightItem = items[0] || null;
		} else if (blockedItem) {
			dnsStatus = "blocked_region";
			dnsHighlightItem = blockedItem;
		} else if (exitCc && overCountries.length > 0 && !overCountries.includes(exitCc)) {
			dnsStatus = "overseas_diff";
			dnsHighlightItem = diffOverseasItem || overDns[0] || null;
		} else {
			dnsStatus = "clean";
			dnsHighlightItem = overDns[0] || null;
		}
	} else if (dnsDone) {
		dnsStatus = "failed";
	}

	// 2. WebRTC 状态与实测摘要（基于真实的 webrtc.entries / candidates）
	let rtcStatus = "pending";
	let rtcDetail = "";
	let rtcSummaryZh = "";
	let rtcSummaryEn = "";
	if (webrtc) {
		const entries = Array.isArray(webrtc.entries)
			? webrtc.entries
			: Array.isArray(webrtc.candidates)
				? webrtc.candidates
				: [];
		const stunCount = webrtc.stunCount || 4;
		const pubEntries = entries.filter((e) => e?.kind === "public" && e.address);
		const tunEntries = entries.filter((e) => e?.kind === "local" && /^198\.(18|19)\./.test(String(e.address || "")));
		const lanEntries = entries.filter((e) => e?.kind === "local" && !/^198\.(18|19)\./.test(String(e.address || "")));
		const hasMdns = entries.some((e) => e?.kind === "mdns");

		const refV4 = aiIp || overseasV4 || "";
		const refV6 = overseasV6 || "";
		const cnPubHit = pubEntries.find(
			(e) =>
				(domesticIp && e.address === domesticIp && e.address !== aiIp) ||
				(domesticV6 && e.address === domesticV6 && e.address !== aiIp),
		);
		const mismatchPubHit = pubEntries.find((e) => {
			if (e.address.includes(":")) {
				return refV6 ? e.address !== refV6 : Boolean(aiIp && e.address !== aiIp);
			}
			return Boolean(refV4 && e.address !== refV4);
		});

		if (cnPubHit) {
			rtcStatus = "cn_leak";
			rtcDetail = cnPubHit.address;
			rtcSummaryZh = `暴露国内真 IP (${rtcDetail})`;
			rtcSummaryEn = `Leaked CN IP (${rtcDetail})`;
		} else if (mismatchPubHit) {
			rtcStatus = "public_mismatch";
			rtcDetail = mismatchPubHit.address;
			rtcSummaryZh = `公网反射 ${rtcDetail} ≠ 出口`;
			rtcSummaryEn = `Reflected ${rtcDetail} ≠ exit`;
		} else if (tunEntries.length > 0) {
			rtcStatus = "tun_exposed";
			rtcDetail = tunEntries[0].address;
			rtcSummaryZh = `暴露代理网卡 ${rtcDetail}`;
			rtcSummaryEn = `Proxy TUN ${rtcDetail}`;
		} else if (lanEntries.length > 0) {
			rtcStatus = "lan_leak";
			rtcDetail = lanEntries[0].address;
			rtcSummaryZh = `暴露内网 ${rtcDetail}`;
			rtcSummaryEn = `LAN IP ${rtcDetail}`;
		} else {
			rtcStatus = "clean";
			if (pubEntries.length > 0) {
				rtcSummaryZh = `${stunCount} 路 STUN · 反射 IP 匹配出口 (${pubEntries[0].address})`;
				rtcSummaryEn = `${stunCount} STUN · matches exit (${pubEntries[0].address})`;
			} else if (hasMdns) {
				rtcSummaryZh = `${stunCount} 路 STUN · mDNS 匿名保护`;
				rtcSummaryEn = `${stunCount} STUN · mDNS protected`;
			} else if (webrtc.supported === false) {
				rtcSummaryZh = "浏览器已禁用 WebRTC";
				rtcSummaryEn = "WebRTC disabled";
			} else {
				rtcSummaryZh = `${stunCount} 路 STUN · 无候选暴露`;
				rtcSummaryEn = `${stunCount} STUN · 0 exposed`;
			}
		}
	}

	// 3. 关联域名分流一致性（如 claude.ai vs docs.anthropic.com；chatgpt.com vs api.openai.com）
	let splitDiff = "pending";
	const validPeers = (Array.isArray(splitPeers) ? splitPeers : []).filter((p) => p?.ok && p.ip);
	if (validPeers.length >= 2) {
		const ips = new Set(validPeers.map((p) => p.ip));
		const ccs = new Set(validPeers.map((p) => String(p.loc || "").toUpperCase()).filter(Boolean));
		if (ccs.size > 1) splitDiff = "cross_country";
		else if (ips.size > 1) splitDiff = "multi_ip";
		else splitDiff = "aligned";
	} else if (validPeers.length === 1) {
		splitDiff = "aligned";
	}

	return {
		dnsStatus,
		dnsHighlightItem,
		dnsProbeCount: overDns.length,
		dnsTotalCount: items.length,
		overDnsCountries: Array.from(new Set(overCountries)),
		rtcStatus,
		rtcDetail,
		rtcSummaryZh,
		rtcSummaryEn,
		splitDiff,
	};
}

const CLAUDE_SCORE_TIERS = [
	{
		min: 90,
		tone: "good",
		tierZh: "极佳可信",
		tierEn: "Highly Trusted",
		summaryZh: "纯净低风控 · 本地时区与语言全对齐 · 适合主力 Claude 账号",
		summaryEn: "Low risk & fully aligned · ideal for primary Claude accounts",
	},
	{
		min: 75,
		tone: "blue",
		tierZh: "良好可用",
		tierEn: "Good",
		summaryZh: "整体可控 · 存在少量环境差异或轻度风控信号 · 日常 Claude 对话可用",
		summaryEn: "Minor risk or env drift · suitable for daily Claude workflows",
	},
	{
		min: 58,
		tone: "warn",
		tierZh: "一般 · 留意验证",
		tierEn: "Fair · Watch Risk",
		summaryZh: "存在机房/代理特征、分流混杂或环境差异 · Claude 易触发人机验证或风控",
		summaryEn: "Datacenter/proxy, split drift or env mismatch · watch verification",
	},
	{
		min: 0,
		tone: "danger",
		tierZh: "高危受限",
		tierEn: "High Risk",
		summaryZh: "非支持区或多项高危泄露/风险 · Claude 易直接拒绝服务或封号",
		summaryEn: "Unsupported region or severe risk/leaks · avoid primary Claude use",
	},
];

const CHATGPT_SCORE_TIERS = [
	{
		min: 88,
		tone: "good",
		tierZh: "满血稳定",
		tierEn: "Full Strength",
		summaryZh: "低风控高信任 · PoW 极低 · 推理/旗舰模型不易静默降智",
		summaryEn: "Low risk & PoW · flagship models stay full-strength",
	},
	{
		min: 70,
		tone: "blue",
		tierZh: "正常可用",
		tierEn: "Usable · Minor PoW",
		summaryZh: "处于官方支持区且主站连通 · OpenAI 容忍度较高，日常可流畅使用",
		summaryEn: "Supported & reachable · tolerable PoW for normal daily usage",
	},
	{
		min: 50,
		tone: "warn",
		tierZh: "可用 · 易降智",
		tierEn: "Degrade Prone",
		summaryZh: "虽能正常访问，但机房/风险或泄露信号可能抬高 PoW 难度或触发静默降智",
		summaryEn: "Accessible, though hosting/risk/leak traits may raise PoW or silently downgrade",
	},
	{
		min: 0,
		tone: "warn",
		tierZh: "易降智 · 频繁验证",
		tierEn: "Heavy PoW / Downgrade",
		summaryZh: "高风险共享段仍通常可访问，但推理能力易被静默降级或频繁弹验证",
		summaryEn: "Often still reachable, yet prone to silent model downgrade & challenges",
	},
];

const IP_INTEL_PROFILES = {
	claude: {
		riskThreshold: 12,
		calcRiskPen: (v) => Math.min(30, Math.round((v - 8) * 0.55)),
		scFloor: 25,
		calcScPen: (sc) => Math.min(10, Math.round((sc - 15) * 0.25)),
		blPen: 24,
		proxyConfirmedPen: 14,
		proxySinglePen: 4,
		hostingPen: 14,
		businessPen: 4,
		broadcastPen: 5,
		cleanLabelZh: (v) => `出口纯净 (${v}%)`,
		cleanLabelEn: (v) => `Clean IP (${v}%)`,
		blLabelZh: (c) => (c > 0 ? `黑名单命中 (${c})` : "高危匿名/滥用"),
		blLabelEn: () => "Blacklist / High Risk",
		proxyLabelZh: "多库检出代理 / VPN",
		proxyLabelEn: "Confirmed Proxy / VPN",
		singleProxyLabelZh: "单库代理标记",
		singleProxyLabelEn: "Single-DB Proxy Flag",
		hostingLabelZh: "机房 IDC 属性",
		hostingLabelEn: "Datacenter IP",
	},
	gpt: {
		riskThreshold: 15,
		calcRiskPen: (v) => Math.min(20, Math.round((v - 10) * 0.28)),
		scFloor: 30,
		calcScPen: (sc) => Math.min(6, Math.round((sc - 20) * 0.15)),
		blPen: 16,
		proxyConfirmedPen: 6,
		proxySinglePen: 2,
		hostingPen: 8,
		businessPen: 2,
		broadcastPen: 3,
		cleanLabelZh: (v) => `低风险出口 (${v}%)`,
		cleanLabelEn: (v) => `Low IP Risk (${v}%)`,
		blLabelZh: (c) => (c > 0 ? `黑名单命中 (${c} · 易降智)` : "滥用记录（易降智）"),
		blLabelEn: () => "Blacklist / Abuse (Downgrade Risk)",
		proxyLabelZh: "多库代理 / VPN（PoW 略高）",
		proxyLabelEn: "Proxy / VPN (Higher PoW)",
		singleProxyLabelZh: "单库代理标记（PoW 略高）",
		singleProxyLabelEn: "Single-DB Proxy Flag",
		hostingLabelZh: "机房 IDC（偶发降智）",
		hostingLabelEn: "Datacenter (Minor Downgrade)",
	},
	gemini: {
		riskThreshold: 15,
		calcRiskPen: (v) => Math.min(14, Math.round((v - 10) * 0.18)),
		scFloor: 35,
		calcScPen: () => 3,
		blPen: 16,
		proxyConfirmedPen: 5,
		proxySinglePen: 2,
		hostingPen: 6,
		businessPen: 0,
		broadcastPen: 3,
		cleanLabelZh: (v) => `低风险出口 (${v}%)`,
		cleanLabelEn: (v) => `Low IP Risk (${v}%)`,
		blLabelZh: (c) => (c > 0 ? `黑名单命中 (${c} · 易弹验证)` : "滥用记录（易弹验证）"),
		blLabelEn: () => "Blacklist / Abuse (Captcha)",
		proxyLabelZh: "多库代理 / VPN 标记",
		proxyLabelEn: "Proxy / VPN Flag",
		singleProxyLabelZh: "单库代理标记",
		singleProxyLabelEn: "Single-DB Proxy Flag",
		hostingLabelZh: "机房 IDC（偶发验证码）",
		hostingLabelEn: "Datacenter (Minor Captcha)",
	},
};

function appendServiceIpIntelFactors(aiIntel, factors, serviceKey) {
	let penalty = 0;
	if (!aiIntel) return penalty;

	const cfg = IP_INTEL_PROFILES[serviceKey] || IP_INTEL_PROFILES.claude;
	const nq = aiIntel.nq || {};
	const sec = nq.securityFlags || {};
	const blCount = nq.blacklistSummary?.listedCount ?? aiIntel.dnsbl?.listedCount ?? 0;
	const riskVal = typeof nq.riskScore === "number" ? nq.riskScore : Math.max(0, 100 - (aiIntel.score ?? 85));
	const scVal = typeof nq.scamalyticsScore === "number" ? nq.scamalyticsScore : null;

	if (riskVal > cfg.riskThreshold) {
		const pen = cfg.calcRiskPen(riskVal);
		penalty += pen;
		factors.push({
			ok: riskVal <= 22,
			delta: -pen,
			labelZh: `出口风险分 ${riskVal}%`,
			labelEn: `IP Risk ${riskVal}%`,
		});
	} else {
		if (scVal !== null && scVal >= cfg.scFloor) {
			const scPen = cfg.calcScPen(scVal);
			if (scPen > 0) {
				penalty += scPen;
				factors.push({
					ok: false,
					delta: -scPen,
					labelZh: `Scamalytics 欺诈分 ${scVal}%`,
					labelEn: `Scamalytics ${scVal}%`,
				});
			}
		} else {
			factors.push({ ok: true, delta: 0, labelZh: cfg.cleanLabelZh(riskVal), labelEn: cfg.cleanLabelEn(riskVal) });
		}
	}

	if (sec.tor || sec.abuser || blCount > 0) {
		penalty += cfg.blPen;
		factors.push({ ok: false, delta: -cfg.blPen, labelZh: cfg.blLabelZh(blCount), labelEn: cfg.blLabelEn() });
	}

	const isConfirmedProxy = Boolean(sec.proxyConfirmed || (sec.proxy && sec.proxyConfirmed !== false) || sec.vpn || sec.residentialProxy);
	const isSingleProxy = !isConfirmedProxy && Boolean((sec.proxyVoteCount || 0) === 1 || (sec.vpnVoteCount || 0) === 1);
	if (isConfirmedProxy) {
		penalty += cfg.proxyConfirmedPen;
		factors.push({ ok: false, delta: -cfg.proxyConfirmedPen, labelZh: cfg.proxyLabelZh, labelEn: cfg.proxyLabelEn });
	} else if (isSingleProxy) {
		penalty += cfg.proxySinglePen;
		factors.push({ ok: false, delta: -cfg.proxySinglePen, labelZh: cfg.singleProxyLabelZh, labelEn: cfg.singleProxyLabelEn });
	}

	if (aiIntel.ipType === "hosting") {
		penalty += cfg.hostingPen;
		factors.push({ ok: false, delta: -cfg.hostingPen, labelZh: cfg.hostingLabelZh, labelEn: cfg.hostingLabelEn });
	} else if (aiIntel.ipType === "business" && cfg.businessPen > 0) {
		penalty += cfg.businessPen;
		factors.push({ ok: false, delta: -cfg.businessPen, labelZh: "企业商宽段", labelEn: "Business IP" });
	}

	if (aiIntel.origin?.isBroadcast && cfg.broadcastPen > 0) {
		penalty += cfg.broadcastPen;
		factors.push({ ok: false, delta: -cfg.broadcastPen, labelZh: "广播段 IP", labelEn: "Broadcast IP" });
	}
	return penalty;
}

// 分厂商设置 DNS/WebRTC 权重：Claude 风控最严、账号封禁最激进，所以权重最高；ChatGPT 主要看 IP 信誉/地区和 Cloudflare/Sentinel，App 端没有 WebRTC，所以最低；Gemini 的地区判定基于 IP 和 Google 前端的地理 DNS 路由，所以 DNS 比 WebRTC 更值得关注
const ENV_PENALTY_TABLES = {
	claude: {
		dualCross: 8,
		splitCross: 10,
		splitMulti: 5,
		dns: { cn_leak: 8, blocked_region: 8, domestic_only: 6, overseas_diff: 2 },
		rtc: { cn_leak: 10, public_mismatch: 6, tun_exposed: 2, lan_leak: 1 },
		tz: { cn_tz: 12, mismatch: 9, offset_city_diff: 5 },
		lang: { mismatch: 5, zh_script_diff: 3 },
	},
	gpt: {
		dualCross: 6,
		splitCross: 8,
		splitMulti: 4,
		dns: { cn_leak: 4, blocked_region: 4, domestic_only: 3, overseas_diff: 1 },
		rtc: { cn_leak: 4, public_mismatch: 2, tun_exposed: 1, lan_leak: 0 },
		tz: { cn_tz: 5, mismatch: 3, offset_city_diff: 2 },
		lang: { mismatch: 2, zh_script_diff: 1 },
	},
	gemini: {
		dualCross: 8,
		splitCross: 0,
		splitMulti: 0,
		dns: { cn_leak: 6, blocked_region: 8, domestic_only: 4, overseas_diff: 2 },
		rtc: { cn_leak: 5, public_mismatch: 3, tun_exposed: 1, lan_leak: 0 },
		tz: { cn_tz: 4, mismatch: 2, offset_city_diff: 2 },
		lang: { mismatch: 0, zh_script_diff: 0 },
	},
};

function appendServiceLeakAndEnvFactors({
	serviceKey,
	factors,
	dualStackRisk,
	splitDiff,
	dnsStatus,
	dnsOk,
	dnsChecked,
	rtcStatus,
	rtcLeak,
	rtcChecked = false,
	tzStatus,
	langStatus,
	langTag,
}) {
	const t = ENV_PENALTY_TABLES[serviceKey] || ENV_PENALTY_TABLES.claude;
	let penalty = 0;

	if (serviceKey !== "gemini" && dualStackRisk === "cross-country" && t.dualCross > 0) {
		penalty += t.dualCross;
		factors.push({ ok: false, delta: -t.dualCross, labelZh: "v4 / v6 出口跨国混杂", labelEn: "v4/v6 Region Mismatch" });
	}

	if (splitDiff === "cross_country" && t.splitCross > 0) {
		penalty += t.splitCross;
		factors.push({ ok: false, delta: -t.splitCross, labelZh: "同系域名分流跨国分裂", labelEn: "Cross-Country Split" });
	} else if (splitDiff === "multi_ip" && t.splitMulti > 0) {
		penalty += t.splitMulti;
		factors.push({ ok: false, delta: -t.splitMulti, labelZh: "多出口 IP 混流", labelEn: "Multi-IP Split" });
	}

	const effDns = dnsStatus || (dnsChecked ? (dnsOk ? "clean" : "domestic_only") : "pending");
	const DNS_LABELS = {
		cn_leak: ["海外 DNS 回落国内泄露", "Global DNS CN Leak"],
		blocked_region: ["DNS 解析落入 AI 非支持区", "DNS In Blocked Region"],
		domestic_only: ["DNS 仅国内解析", "DNS Domestic Only"],
		overseas_diff: ["海外 DNS 跨国解析", "Cross-Border DNS"],
	};
	if (effDns && DNS_LABELS[effDns] && t.dns[effDns] > 0) {
		const p = t.dns[effDns];
		penalty += p;
		factors.push({ ok: false, delta: -p, labelZh: DNS_LABELS[effDns][0], labelEn: DNS_LABELS[effDns][1] });
	} else if (effDns === "clean" && (dnsChecked || dnsStatus === "clean")) {
		factors.push({ ok: true, delta: 0, labelZh: "DNS 无泄露", labelEn: "DNS Clean" });
	}

	const effRtc = rtcStatus || (rtcLeak ? "public_mismatch" : "clean");
	const RTC_LABELS = {
		cn_leak: ["WebRTC 暴露国内真实 IP", "WebRTC CN IP Leak"],
		public_mismatch: ["WebRTC 公网 IP 与出口不一致", "WebRTC Public IP Mismatch"],
		tun_exposed: ["WebRTC 暴露虚拟网卡 IP", "WebRTC Proxy TUN Exposed"],
		lan_leak: ["WebRTC 暴露局域网内网 IP", "WebRTC LAN IP Leak"],
	};
	if (effRtc && RTC_LABELS[effRtc] && t.rtc[effRtc] > 0) {
		const p = t.rtc[effRtc];
		penalty += p;
		factors.push({ ok: false, delta: -p, labelZh: RTC_LABELS[effRtc][0], labelEn: RTC_LABELS[effRtc][1] });
	} else if (effRtc === "clean" && (rtcChecked || rtcStatus === "clean")) {
		factors.push({ ok: true, delta: 0, labelZh: "WebRTC 无泄露", labelEn: "WebRTC Clean" });
	}

	const TZ_LABELS = {
		cn_tz: ["暴露中国大陆时区", "Mainland CN Timezone"],
		mismatch: ["时区与出口跨区", "Timezone Mismatch"],
		offset_city_diff: ["时区同偏移异城", "Same Offset · Diff City"],
	};
	if (tzStatus && TZ_LABELS[tzStatus] && t.tz[tzStatus] > 0) {
		const p = t.tz[tzStatus];
		penalty += p;
		factors.push({ ok: false, delta: -p, labelZh: TZ_LABELS[tzStatus][0], labelEn: TZ_LABELS[tzStatus][1] });
	}

	const LANG_LABELS = {
		mismatch: ["语言与出口地区不一致", "Language Mismatch"],
		zh_script_diff: ["中文简繁与当地不一致", "Chinese Script Diff"],
	};
	if (langStatus && LANG_LABELS[langStatus] && t.lang[langStatus] > 0) {
		const p = t.lang[langStatus];
		penalty += p;
		factors.push({ ok: false, delta: -p, labelZh: LANG_LABELS[langStatus][0], labelEn: LANG_LABELS[langStatus][1] });
	}

	return penalty;
}

/**
 * 评估 ChatGPT / OpenAI 专属信任分：
 * 核心关注地区准入、主站/API 连通与泄露，机房/风险/跨区仅影响 PoW 与静默降智概率
 */
export function evaluateChatGptTrustScore({
	support,
	aiIntel,
	dualStackRisk,
	splitDiff,
	rtt1Ok,
	rtt2Ok,
	dnsStatus,
	dnsOk,
	dnsChecked,
	rtcStatus,
	rtcLeak,
	rtcChecked = false,
	tzStatus,
	langStatus,
	langTag,
}) {
	const factors = [];
	let score = 100;
	let hardBlockReason = "";

	if (support?.supported === false) {
		score = 15;
		hardBlockReason = "region";
		factors.push({ ok: false, delta: -85, labelZh: `非官方开放区 (${support.cc})`, labelEn: `Unsupported (${support.cc})` });
	} else if (support?.supported === true) {
		factors.push({ ok: true, delta: 0, labelZh: `支持地区 (${support.cc})`, labelEn: `Region OK (${support.cc})` });
	}

	if (rtt1Ok === false && rtt2Ok === false) {
		score -= 48;
		if (!hardBlockReason) hardBlockReason = "endpoint";
		factors.push({ ok: false, delta: -48, labelZh: "主站与 API 均不可达", labelEn: "Endpoints Unreachable" });
	} else if (rtt1Ok === false) {
		score -= 30;
		if (!hardBlockReason) hardBlockReason = "main";
		factors.push({ ok: false, delta: -30, labelZh: "chatgpt.com 主站不可达", labelEn: "chatgpt.com Unreachable" });
	} else if (rtt1Ok === true) {
		factors.push({ ok: true, delta: 0, labelZh: "官网可用性正常", labelEn: "Service Reachable" });
	}

	if (dualStackRisk === "cn-v6") {
		score -= 18;
		factors.push({ ok: false, delta: -18, labelZh: "IPv6 直连禁区风险", labelEn: "Domestic IPv6 Risk" });
	}

	score -= appendServiceIpIntelFactors(aiIntel, factors, "gpt");
	score -= appendServiceLeakAndEnvFactors({
		serviceKey: "gpt",
		factors,
		dualStackRisk,
		splitDiff,
		dnsStatus,
		dnsOk,
		dnsChecked,
		rtcStatus,
		rtcLeak,
		rtcChecked,
		tzStatus,
		langStatus,
		langTag,
	});

	if (hardBlockReason === "region") {
		score = Math.min(18, score);
		const isHkMo = support?.cc === "HK" || support?.cc === "MO";
		return {
			score: Math.max(5, Math.round(score)),
			tone: "danger",
			tierZh: "地区不支持",
			tierEn: "Region Blocked",
			summaryZh: isHkMo
				? `OpenAI 官方（含网页与手机 App）仍未开放 ${support.cc} · 若部分节点 App 偶发可用多源于服务端 DNS 分流或广播库间差异，直连仍会拒服`
				: `当前出口位于 OpenAI 非开放区 (${support?.cc || "-"}) · 网页与客户端均将直接拒服`,
			summaryEn: isHkMo
				? `OpenAI officially blocks ${support.cc} on both Web & Mobile Apps · occasional App access comes from server DNS routing or broadcast GeoIP lag`
				: `Exit region (${support?.cc || "-"}) is blocked by OpenAI · direct access denied`,
			factors,
		};
	}
	if (hardBlockReason === "endpoint" || hardBlockReason === "main") {
		score = Math.max(18, Math.min(46, Math.round(score)));
		return {
			score,
			tone: "danger",
			tierZh: "连接受阻",
			tierEn: "Connection Blocked",
			summaryZh: "chatgpt.com 主站探测不可达 · 请检查代理规则或切换节点",
			summaryEn: "chatgpt.com unreachable · check proxy routing or switch node",
			factors,
		};
	}

	score = Math.max(40, Math.min(100, Math.round(score)));
	const tier = CHATGPT_SCORE_TIERS.find((t) => score >= t.min) || CHATGPT_SCORE_TIERS[CHATGPT_SCORE_TIERS.length - 1];
	return {
		score,
		tone: tier.tone,
		tierZh: tier.tierZh,
		tierEn: tier.tierEn,
		summaryZh: tier.summaryZh,
		summaryEn: tier.summaryEn,
		factors,
	};
}

/**
 * 综合计算 AI 信任评分：按 service 分流至 ChatGPT 专属模型或 Claude 严格风控模型
 */
export function evaluateAiTrustScore({
	service = "claude",
	support,
	aiIntel,
	dualStackRisk,
	splitDiff,
	rtt1Ok,
	rtt2Ok,
	dnsStatus,
	dnsOk,
	dnsChecked,
	rtcStatus,
	rtcLeak,
	rtcChecked = false,
	tzStatus,
	langStatus,
	langTag,
}) {
	if (service === "gpt") {
		return evaluateChatGptTrustScore({
			support,
			aiIntel,
			dualStackRisk,
			splitDiff,
			rtt1Ok,
			rtt2Ok,
			dnsStatus,
			dnsOk,
			dnsChecked,
			rtcStatus,
			rtcLeak,
			rtcChecked,
			tzStatus,
			langStatus,
			langTag,
		});
	}

	const factors = [];
	let score = 100;

	if (support?.supported === false) {
		score = 15;
		factors.push({ ok: false, delta: -85, labelZh: `非官方开放区 (${support.cc})`, labelEn: `Unsupported (${support.cc})` });
	} else if (support?.supported === true) {
		factors.push({ ok: true, delta: 0, labelZh: `支持地区 (${support.cc})`, labelEn: `Region OK (${support.cc})` });
	}

	score -= appendServiceIpIntelFactors(aiIntel, factors, "claude");

	if (rtt1Ok === false) {
		score -= 20;
		factors.push({ ok: false, delta: -20, labelZh: "主站连通异常", labelEn: "Main Endpoint Failed" });
	} else if (rtt1Ok === true && rtt2Ok !== false) {
		factors.push({ ok: true, delta: 0, labelZh: "官网可用性正常", labelEn: "Service Reachable" });
	}

	if (dualStackRisk === "cn-v6") {
		score -= 18;
		factors.push({ ok: false, delta: -18, labelZh: "IPv6 直连国内风险", labelEn: "Domestic IPv6 Leak" });
	}

	score -= appendServiceLeakAndEnvFactors({
		serviceKey: "claude",
		factors,
		dualStackRisk,
		splitDiff,
		dnsStatus,
		dnsOk,
		dnsChecked,
		rtcStatus,
		rtcLeak,
		rtcChecked,
		tzStatus,
		langStatus,
		langTag,
	});

	if (support?.supported === false) {
		score = Math.min(18, score);
	}
	score = Math.max(5, Math.min(100, Math.round(score)));
	const tier = CLAUDE_SCORE_TIERS.find((t) => score >= t.min) || CLAUDE_SCORE_TIERS[CLAUDE_SCORE_TIERS.length - 1];

	return {
		score,
		tone: tier.tone,
		tierZh: tier.tierZh,
		tierEn: tier.tierEn,
		summaryZh: tier.summaryZh,
		summaryEn: tier.summaryEn,
		factors,
	};
}

// Google Antigravity 与 Gemini 消费级网页/App 已正式开放 HK / MO，中国大陆 CN 等受限区仍不在列
const GEMINI_BLOCKED = new Set(["CN", "RU", "BY", "KP", "IR", "SY", "CU", "VE"]);
const GEMINI_TIER1 = new Set(["US", "SG", "JP", "TW", "KR", "CA", "AU", "NZ"]);
const GEMINI_HK_MO = new Set(["HK", "MO"]);
const GEMINI_EEA = new Set(["GB", "DE", "FR", "NL", "IT", "ES", "PL", "SE", "CH", "IE", "AT", "BE", "DK", "FI", "NO", "PT", "CZ"]);

/**
 * 校验 Gemini / Antigravity 官方支持地区与分级（黄金首发区 vs 港澳开放区 vs 欧洲 EEA vs 非支持禁区）
 */
export function checkGeminiRegionSupport(countryCode) {
	const cc = String(countryCode || "").trim().toUpperCase();
	if (!cc) {
		return { supported: null, tier: "unknown", cc: "", labelZh: "待检出地区", labelEn: "Pending Region" };
	}
	if (GEMINI_BLOCKED.has(cc)) {
		return {
			supported: false,
			tier: "blocked",
			cc,
			labelZh: `非官方开放区 (${cc})`,
			labelEn: `Blocked Region (${cc})`,
		};
	}
	if (GEMINI_TIER1.has(cc)) {
		return {
			supported: true,
			tier: "tier1",
			cc,
			labelZh: `黄金首发支持区 (${cc})`,
			labelEn: `Tier-1 Supported (${cc})`,
		};
	}
	if (GEMINI_HK_MO.has(cc)) {
		return {
			supported: true,
			tier: "hk_mo",
			cc,
			labelZh: `官方支持区 (${cc} · AGY & Gemini 已开放)`,
			labelEn: `Supported (${cc} · AGY & Gemini Open)`,
		};
	}
	if (GEMINI_EEA.has(cc)) {
		return {
			supported: true,
			tier: "eea",
			cc,
			labelZh: `欧洲支持区 (${cc} · 部分功能滞后)`,
			labelEn: `EEA/UK (${cc} · Some Gates)`,
		};
	}
	return {
		supported: true,
		tier: "standard",
		cc,
		labelZh: `标准支持区 (${cc})`,
		labelEn: `Supported Region (${cc})`,
	};
}

const GEMINI_SCORE_TIERS = [
	{
		min: 90,
		tone: "good",
		tierZh: "极佳适配",
		tierEn: "Ideal for Gemini & Antigravity",
		summaryZh: "黄金支持区 · Google 未送中 · Antigravity & Gemini 全通",
		summaryEn: "Tier-1 region · zero Google geo-drift · all endpoints reachable",
	},
	{
		min: 74,
		tone: "blue",
		tierZh: "良好可用",
		tierEn: "Good",
		summaryZh: "地区、防送中与核心链路均已通过 · 日常可稳定使用（请留意 Google 账号所属区）",
		summaryEn: "Region, geo-drift & core links pass · stable daily usage (verify Google account region)",
	},
	{
		min: 52,
		tone: "warn",
		tierZh: "可用 · 易弹验证",
		tierEn: "Usable · Captcha Prone",
		summaryZh: "核心通路可用，但风控/泄露或跨区信号可能触发 reCAPTCHA 频繁验证",
		summaryEn: "Reachable, though IP/leak/drift traits may trigger frequent reCAPTCHA checks",
	},
];

/**
 * 计算 Gemini / Antigravity 专项信任评分：
 * 核心依据是 Google 官方账号+IP 双重区域校验、防送中（Geo-Drift）、IPv6 双栈分流、DNS 落区与三层端点可达性
 */
export function evaluateGeminiTrustScore({
	support,
	aiIntel,
	googleCnRisk,
	dualStackRisk,
	agWebOk,
	agApiOk,
	geminiWebOk,
	googleSearchOk,
	googleYtOk,
	dnsStatus,
	dnsOk,
	dnsChecked,
	rtcStatus,
	rtcLeak,
	rtcChecked = false,
	tzStatus,
	langStatus,
	langTag,
}) {
	const factors = [];
	let score = 100;
	let hardBlockReason = "";

	if (support?.supported === false) {
		score = 15;
		hardBlockReason = "region";
		factors.push({ ok: false, delta: -85, labelZh: `封禁/禁区 (${support.cc})`, labelEn: `Blocked (${support.cc})` });
	} else if (support?.tier === "tier1") {
		factors.push({ ok: true, delta: 0, labelZh: `黄金支持区 (${support.cc})`, labelEn: `Tier-1 (${support.cc})` });
	} else if (support?.tier === "hk_mo") {
		factors.push({ ok: true, delta: 0, labelZh: `官方支持区 (${support.cc})`, labelEn: `Supported (${support.cc})` });
	} else if (support?.tier === "eea") {
		score -= 3;
		factors.push({ ok: true, delta: -3, labelZh: `欧洲区微幅受限 (${support.cc})`, labelEn: `EEA Gate (${support.cc})` });
	} else if (support?.supported === true) {
		factors.push({ ok: true, delta: 0, labelZh: `支持地区 (${support.cc})`, labelEn: `Region OK (${support.cc})` });
	}

	const cnLevel = googleCnRisk?.level || "";
	if (cnLevel === "high" || cnLevel === "cn") {
		score -= 36;
		if (!hardBlockReason) hardBlockReason = "cn-drift";
		factors.push({ ok: false, delta: -36, labelZh: "Google / YT 存在送中风险", labelEn: "Google CN Geo-Drift" });
	} else if (cnLevel === "warn" && googleCnRisk?.intlHkOnly) {
		// Gemini 与 Antigravity 已开放港澳地区，少数国际库标 HK 且无跨大洲偏移时不再当作异常漂移扣分
		factors.push({ ok: true, delta: 0, labelZh: "Google 未见送中", labelEn: "No CN Geo-Drift" });
	} else if (cnLevel === "warn") {
		score -= 12;
		factors.push({ ok: false, delta: -12, labelZh: "Google 国际库地区漂移", labelEn: "Geo Drift Warning" });
	} else if (cnLevel === "clean") {
		factors.push({ ok: true, delta: 0, labelZh: "Google 未见送中", labelEn: "No CN Geo-Drift" });
	}

	const agFail = agWebOk === false || agApiOk === false;
	const geminiFail = geminiWebOk === false;
	const googleFail = googleSearchOk === false || googleYtOk === false;
	if (agFail) {
		score -= 22;
		factors.push({ ok: false, delta: -22, labelZh: "Antigravity 核心链路异常", labelEn: "Antigravity Unreachable" });
	}
	if (geminiFail) {
		score -= 16;
		factors.push({ ok: false, delta: -16, labelZh: "Gemini 网页不可达", labelEn: "Gemini Web Failed" });
	}
	if (googleFail) {
		score -= 10;
		factors.push({ ok: false, delta: -10, labelZh: "Google 基础服务受阻", labelEn: "Google Base Failed" });
	}
	if (agFail && geminiFail && !hardBlockReason) {
		hardBlockReason = "endpoint";
	}
	if (!agFail && !geminiFail && !googleFail && agWebOk === true && geminiWebOk === true) {
		factors.push({ ok: true, delta: 0, labelZh: "Antigravity & Gemini 全通", labelEn: "AG & Gemini Reachable" });
	}

	if (dualStackRisk === "cn-v6") {
		score -= 18;
		factors.push({ ok: false, delta: -18, labelZh: "IPv6 直连国内防送中警告", labelEn: "Domestic IPv6 Leak" });
	} else if (dualStackRisk === "cross-country") {
		score -= 8;
		factors.push({ ok: false, delta: -8, labelZh: "v4 / v6 出口跨国混杂", labelEn: "v4/v6 Region Mismatch" });
	} else if (dualStackRisk === "clean" || dualStackRisk === "v4-only") {
		factors.push({ ok: true, delta: 0, labelZh: "双栈出口安全", labelEn: "Dual-Stack Clean" });
	}

	score -= appendServiceIpIntelFactors(aiIntel, factors, "gemini");
	score -= appendServiceLeakAndEnvFactors({
		serviceKey: "gemini",
		factors,
		dualStackRisk,
		splitDiff: "pending",
		dnsStatus,
		dnsOk,
		dnsChecked,
		rtcStatus,
		rtcLeak,
		rtcChecked,
		tzStatus,
		langStatus,
		langTag,
	});

	if (hardBlockReason === "region") {
		score = Math.max(5, Math.min(18, Math.round(score)));
		return {
			score,
			tone: "danger",
			tierZh: "地区封禁",
			tierEn: "Region Blocked",
			summaryZh: `当前出口位于 Gemini / Antigravity 非开放区 (${support?.cc || "-"}) · 请切换支持地区节点`,
			summaryEn: `Exit region (${support?.cc || "-"}) is blocked by Google · switch to a supported region`,
			factors,
		};
	}

	if (hardBlockReason === "cn-drift" || hardBlockReason === "endpoint") {
		score = Math.max(15, Math.min(45, Math.round(score)));
		const isDrift = hardBlockReason === "cn-drift";
		return {
			score,
			tone: "danger",
			tierZh: isDrift ? "送中高危" : "核心阻断",
			tierEn: isDrift ? "CN Geo-Drift Risk" : "Core Blocked",
			summaryZh: isDrift
				? "检测到 Google / YouTube 送中特征 · 易导致 Antigravity 锁区或触发验证"
				: "Antigravity 与 Gemini 核心端点均不可达 · 请排查当前代理连通性",
			summaryEn: isDrift
				? "Google CN geo-drift detected · high risk of Antigravity region lock"
				: "Both Antigravity and Gemini endpoints unreachable · check proxy routing",
			factors,
		};
	}

	score = Math.max(52, Math.min(100, Math.round(score)));
	const tier = GEMINI_SCORE_TIERS.find((t) => score >= t.min) || GEMINI_SCORE_TIERS[GEMINI_SCORE_TIERS.length - 1];

	return {
		score,
		tone: tier.tone,
		tierZh: tier.tierZh,
		tierEn: tier.tierEn,
		summaryZh: tier.summaryZh,
		summaryEn: tier.summaryEn,
		factors,
	};
}

const CLAUDE_BLOCKED = new Set(["CN", "HK", "MO", "RU", "BY", "KP", "IR", "SY", "CU", "AF", "VE"]);
const GPT_BLOCKED = new Set(["CN", "HK", "MO", "RU", "BY", "KP", "IR", "SY", "CU", "AF", "VE"]);

/**
 * 校验 Claude / ChatGPT 官方地区支持状态
 */
export function checkAiRegionSupport(countryCode, service = "claude") {
	const cc = String(countryCode || "").trim().toUpperCase();
	if (!cc) {
		return { supported: null, cc: "", labelZh: "待检出地区", labelEn: "Pending Region" };
	}
	const blocked = service === "gpt" ? GPT_BLOCKED : CLAUDE_BLOCKED;
	const ok = !blocked.has(cc);
	return {
		supported: ok,
		cc,
		labelZh: ok ? `官方支持地区 (${cc})` : `非官方支持地区 (${cc})`,
		labelEn: ok ? `Supported Region (${cc})` : `Unsupported Region (${cc})`,
	};
}

/**
 * Cloudflare 常用全球 PoP 三字码中文/英文映射表
 */
export const CF_COLO_NAMES = {
	SIN: { zh: "新加坡", en: "Singapore" },
	HKG: { zh: "中国香港", en: "Hong Kong" },
	TPE: { zh: "中国台北", en: "Taipei" },
	KHH: { zh: "中国高雄", en: "Kaohsiung" },
	NRT: { zh: "日本东京", en: "Tokyo" },
	KIX: { zh: "日本大阪", en: "Osaka" },
	FUK: { zh: "日本福冈", en: "Fukuoka" },
	OKA: { zh: "日本冲绳", en: "Okinawa" },
	ICN: { zh: "韩国首尔", en: "Seoul" },
	SJC: { zh: "美国圣何塞", en: "San Jose" },
	LAX: { zh: "美国洛杉矶", en: "Los Angeles" },
	SEA: { zh: "美国西雅图", en: "Seattle" },
	SFO: { zh: "美国旧金山", en: "San Francisco" },
	PHX: { zh: "美国菲尼克斯", en: "Phoenix" },
	DEN: { zh: "美国丹佛", en: "Denver" },
	DFW: { zh: "美国达拉斯", en: "Dallas" },
	IAH: { zh: "美国休斯顿", en: "Houston" },
	ORD: { zh: "美国芝加哥", en: "Chicago" },
	IAD: { zh: "美国阿什本", en: "Ashburn" },
	EWR: { zh: "美国纽瓦克", en: "Newark" },
	JFK: { zh: "美国纽约", en: "New York" },
	ATL: { zh: "美国亚特兰大", en: "Atlanta" },
	MIA: { zh: "美国迈阿密", en: "Miami" },
	YYZ: { zh: "加拿大多伦多", en: "Toronto" },
	YVR: { zh: "加拿大温哥华", en: "Vancouver" },
	LHR: { zh: "英国伦敦", en: "London" },
	MAN: { zh: "英国曼彻斯特", en: "Manchester" },
	FRA: { zh: "德国法兰克福", en: "Frankfurt" },
	MUC: { zh: "德国慕尼黑", en: "Munich" },
	AMS: { zh: "荷兰阿姆斯特丹", en: "Amsterdam" },
	CDG: { zh: "法国巴黎", en: "Paris" },
	MRS: { zh: "法国马赛", en: "Marseille" },
	MAD: { zh: "西班牙马德里", en: "Madrid" },
	MXP: { zh: "意大利米兰", en: "Milan" },
	ZRH: { zh: "瑞士苏黎世", en: "Zurich" },
	WAW: { zh: "波兰华沙", en: "Warsaw" },
	ARN: { zh: "瑞典斯德哥尔摩", en: "Stockholm" },
	HEL: { zh: "芬兰赫尔辛基", en: "Helsinki" },
	SYD: { zh: "澳大利亚悉尼", en: "Sydney" },
	MEL: { zh: "澳大利亚墨尔本", en: "Melbourne" },
	BNE: { zh: "澳大利亚布里斯班", en: "Brisbane" },
	PER: { zh: "澳大利亚珀斯", en: "Perth" },
	AKL: { zh: "新西兰奥克兰", en: "Auckland" },
	KUL: { zh: "马来西亚吉隆坡", en: "Kuala Lumpur" },
	BKK: { zh: "泰国曼谷", en: "Bangkok" },
	HAN: { zh: "越南河内", en: "Hanoi" },
	SGN: { zh: "越南胡志明", en: "Ho Chi Minh" },
	MNL: { zh: "菲律宾马尼拉", en: "Manila" },
	CGK: { zh: "印度尼西亚雅加达", en: "Jakarta" },
	BOM: { zh: "印度孟买", en: "Mumbai" },
	DEL: { zh: "印度新德里", en: "New Delhi" },
	DXB: { zh: "阿联酋迪拜", en: "Dubai" },
	TLV: { zh: "以色列特拉维夫", en: "Tel Aviv" },
	GRU: { zh: "巴西圣保罗", en: "Sao Paulo" },
	FUO: { zh: "中国佛山", en: "Foshan" },
	PVG: { zh: "中国上海", en: "Shanghai" },
	PEK: { zh: "中国北京", en: "Beijing" },
	CAN: { zh: "中国广州", en: "Guangzhou" },
	SZX: { zh: "中国深圳", en: "Shenzhen" },
};

export function formatColoName(colo, lang = "zh") {
	const code = String(colo || "").trim().toUpperCase();
	if (!code || code === "-") return "-";
	const hit = CF_COLO_NAMES[code];
	if (!hit) return code;
	return `${code} · ${lang === "en" ? hit.en : hit.zh}`;
}

/**
 * 8 路 Cloudflare 套餐等级调度对比探针
 */
export const CF_TIER_TARGETS = [
	{ id: "self", icon: "cloudflare", name: "本站边缘", tier: "Workers", domain: "self" },
	{ id: "cf-free", icon: "cloudflare", name: "Cloudflare 官网", tier: "CF Home", domain: "www.cloudflare.com" },
	{ id: "workers", icon: "cloudflare", name: "Cloudflare Workers", tier: "Workers", domain: "workers.cloudflare.com" },
	{ id: "openai", icon: "openai", name: "OpenAI / ChatGPT", tier: "Enterprise", domain: "openai.com" },
	{ id: "discord", icon: "discord", name: "Discord", tier: "Enterprise", domain: "gateway.discord.gg" },
	{ id: "cf-cn", icon: "cloudflare", name: "Cloudflare 中国", tier: "CF CN / DNS", domain: "www.cloudflare-cn.com" },
	{ id: "speed", icon: "cloudflare", name: "CF Speedtest", tier: "Speed", domain: "speed.cloudflare.com" },
	{ id: "cdnjs", icon: "cloudflare", name: "Cloudflare cdnjs", tier: "Static CDN", domain: "cdnjs.cloudflare.com" },
];

export async function runCfTierComparison(edgeProfile, onUpdate) {
	// 本站边缘数据必须实时取 /api/me：直接打开 #/cloudflare 时 state.edgeProfile 尚未就绪
	let selfProfile = edgeProfile;
	if (!selfProfile || selfProfile.failed) {
		try {
			const start = performance.now();
			const res = await fetchWithTimeout("/api/me", { cache: "no-store" }, 4000);
			if (res.ok) {
				const me = await res.json();
				selfProfile = { ...me, rtt: Math.round(performance.now() - start), failed: false };
			}
		} catch {
			// 下方按 failed 渲染
		}
	}
	await Promise.all(
		CF_TIER_TARGETS.map(async (target) => {
			if (target.domain === "self") {
				onUpdate?.(target, {
					ok: Boolean(selfProfile && !selfProfile.failed),
					ip: selfProfile?.ip || "-",
					colo: selfProfile?.colo || "-",
					loc: selfProfile?.country || "",
					http: selfProfile?.httpProtocol || "-",
					tls: selfProfile?.tlsVersion || "-",
					kex: "-",
					sni: "plaintext",
					warp: "off",
					rtt: selfProfile?.rtt ?? null,
				});
				return;
			}

			const start = performance.now();
			try {
				const res = await fetchWithTimeout(
					`https://${target.domain}/cdn-cgi/trace`,
					{ referrerPolicy: "no-referrer", credentials: "omit" },
					4000,
				);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const parsed = parseTraceText(await res.text());
				onUpdate?.(target, {
					ok: true,
					ip: parsed.ip || "-",
					colo: parsed.colo || "-",
					loc: parsed.loc || "",
					http: parsed.http || "-",
					tls: parsed.tls || "-",
					kex: parsed.kex || "-",
					sni: parsed.sni || "-",
					warp: parsed.warp || "off",
					rtt: Math.round(performance.now() - start),
				});
			} catch {
				onUpdate?.(target, {
					ok: false,
					ip: "-",
					colo: "-",
					loc: "",
					http: "-",
					tls: "-",
					kex: "-",
					sni: "-",
					warp: "-",
					rtt: null,
				});
			}
		}),
	);
}

/**
 * 浏览器直连 speed.cloudflare.com 边缘带宽与抖动测速
 */
export async function runCfEdgeSpeedtest({ onProgress, signal } = {}) {
	const rtts = [];
	for (let i = 0; i < 5; i += 1) {
		if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
		const start = performance.now();
		const res = await fetchWithTimeout(
			`https://speed.cloudflare.com/__down?bytes=0&_t=${Date.now()}_${i}`,
			{ signal, cache: "no-store", referrerPolicy: "no-referrer", credentials: "omit" },
			4000,
		);
		await res.arrayBuffer();
		rtts.push(Math.max(1, Math.round(performance.now() - start)));
		onProgress?.({
			phase: "latency",
			progress: Math.round(((i + 1) / 8) * 100),
			latencyMs: median(rtts),
			jitterMs: rtts.length > 1 ? Math.max(...rtts) - Math.min(...rtts) : 0,
			currentMbps: null,
			peakMbps: null,
			avgMbps: null,
			transferredMb: 0,
		});
	}

	const latencyMs = median(rtts);
	const jitterMs = rtts.length > 1 ? Math.max(...rtts) - Math.min(...rtts) : 0;

	const chunks = [1_000_000, 4_000_000, 8_000_000];
	const speeds = [];
	let totalBytes = 0;
	const downloadStart = performance.now();

	for (let i = 0; i < chunks.length; i += 1) {
		if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
		const size = chunks[i];
		const t0 = performance.now();
		try {
			const res = await fetchWithTimeout(
				`https://speed.cloudflare.com/__down?bytes=${size}&_t=${Date.now()}_${i}`,
				{ signal, cache: "no-store", referrerPolicy: "no-referrer", credentials: "omit" },
				12000,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const buf = await res.arrayBuffer();
			const sec = Math.max(0.02, (performance.now() - t0) / 1000);
			const mbps = (buf.byteLength * 8) / (sec * 1_000_000);
			speeds.push(mbps);
			totalBytes += buf.byteLength;

			const totalSec = Math.max(0.02, (performance.now() - downloadStart) / 1000);
			const avgMbps = (totalBytes * 8) / (totalSec * 1_000_000);
			const peakMbps = Math.max(...speeds);

			onProgress?.({
				phase: i === chunks.length - 1 ? "done" : "download",
				progress: Math.round(((5 + i + 1) / 8) * 100),
				latencyMs,
				jitterMs,
				currentMbps: Number(mbps.toFixed(1)),
				peakMbps: Number(peakMbps.toFixed(1)),
				avgMbps: Number(avgMbps.toFixed(1)),
				transferredMb: Number((totalBytes / (1024 * 1024)).toFixed(1)),
			});
		} catch (err) {
			if (signal?.aborted || err?.name === "AbortError") throw err;
			// 若前面小包已有有效样本，优雅结束并结算均值与峰值，避免末包偶发限流抹掉结果
			if (speeds.length > 0) break;
			throw err;
		}
	}

	return {
		latencyMs,
		jitterMs,
		peakMbps: Number(Math.max(...speeds).toFixed(1)),
		avgMbps: Number(((totalBytes * 8) / (Math.max(0.02, (performance.now() - downloadStart) / 1000) * 1_000_000)).toFixed(1)),
		transferredMb: Number((totalBytes / (1024 * 1024)).toFixed(1)),
	};
}

/**
 * 本地 localStorage 出口 / 节点历史记录（最多保留最近 12 条去重或变更轨迹）
 */
const HISTORY_PREFIX = "ip-test-exit-history-";

export function loadExitHistory(channel) {
	try {
		const raw = localStorage.getItem(`${HISTORY_PREFIX}${channel}`);
		const list = raw ? JSON.parse(raw) : [];
		return Array.isArray(list) ? list : [];
	} catch {
		return [];
	}
}

export function recordExitHistory(channel, entry) {
	if (!entry || !entry.ip || entry.ip === "-") return loadExitHistory(channel);
	const prev = loadExitHistory(channel);
	const last = prev[0];
	// 若与上一条完全相同且间隔在 10 分钟内，仅更新时间戳避免刷屏
	if (last && last.ip === entry.ip && last.colo === entry.colo && Date.now() - (last.ts || 0) < 600_000) {
		const next = [{ ...entry, ts: Date.now() }, ...prev.slice(1)];
		try {
			localStorage.setItem(`${HISTORY_PREFIX}${channel}`, JSON.stringify(next));
		} catch {
			// ignore
		}
		return next;
	}
	const next = [{ ...entry, ts: Date.now() }, ...prev].slice(0, 12);
	try {
		localStorage.setItem(`${HISTORY_PREFIX}${channel}`, JSON.stringify(next));
	} catch {
		// ignore
	}
	return next;
}

export function clearExitHistory(channel) {
	try {
		localStorage.removeItem(`${HISTORY_PREFIX}${channel}`);
	} catch {
		// ignore
	}
	return [];
}

/**
 * 拉取 25 家官方服务实时状态 (/api/status)
 */
export async function fetchOfficialStatuses(fresh = false) {
	try {
		const url = fresh ? `/api/status?fresh=1&_t=${Date.now()}` : "/api/status";
		const res = await fetchWithTimeout(url, { cache: "no-store" }, 8000);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const json = await res.json();
		return json?.ok && Array.isArray(json.items) ? json : { items: [], fetchedAt: "" };
	} catch {
		return { items: [], fetchedAt: "" };
	}
}
