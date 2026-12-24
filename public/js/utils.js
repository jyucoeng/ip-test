/**
 * 通用工具库：安全请求、超时重试、JSONP、隐私脱敏、剪贴板与 Toast 提示
 */

// 严格对齐 IPPure 6 段风险刻度 (0/15/25/40/50/70/100 => 100-risk: 86/76/61/51/31/0)
const PURITY_SCORE_TIERS = [
	{ min: 86, tier: "tier-90", color: "#15803d", softBg: "#dcfce7", border: "#86efac", zh: "极度纯净", en: "Ultra Clean" },
	{ min: 76, tier: "tier-80", color: "#16a34a", softBg: "#e7f9ed", border: "#86efac", zh: "纯净", en: "Clean" },
	{ min: 61, tier: "tier-70", color: "#4d7c0f", softBg: "#ecfccb", border: "#bef264", zh: "中性", en: "Neutral" },
	{ min: 51, tier: "tier-55", color: "#ca8a04", softBg: "#fef9c3", border: "#fde047", zh: "轻度风险", en: "Low Risk" },
	{ min: 31, tier: "tier-40", color: "#ea580c", softBg: "#ffedd5", border: "#fdba74", zh: "中度风险", en: "Moderate Risk" },
	{ min: 0, tier: "tier-0", color: "#dc2626", softBg: "#fee2e2", border: "#fca5a5", zh: "极度风险", en: "Extreme Risk" },
];

/**
 * 纯净度总分（0–100）连续绿→黄→红分级配色（分数越高越绿）
 */
export function getPurityScoreStyle(score, isEn = false) {
	const val = Number.isFinite(Number(score)) ? Math.max(0, Math.min(100, Math.round(Number(score)))) : 0;
	const hit = PURITY_SCORE_TIERS.find((t) => val >= t.min) || PURITY_SCORE_TIERS[PURITY_SCORE_TIERS.length - 1];
	return {
		score: val,
		tier: hit.tier,
		color: hit.color,
		softBg: hit.softBg,
		border: hit.border,
		label: isEn ? hit.en : hit.zh,
	};
}

export const MESSAGES = {
	LOADING: "检测中...",
	TIMEOUT: "超时",
	UNREACHABLE: "不可达",
	ERROR: "获取失败",
	NOT_SUPPORTED: "无 / 不支持",
	UNKNOWN_ISP: "未知运营商",
	UNKNOWN_LOCATION: "未知位置",
};

/**
 * 异步休眠
 */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 生成指定长度的随机小写字母数字串
 */
export const randomString = (length = 12) => {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
	let result = "";
	for (let i = 0; i < length; i += 1) {
		result += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return result;
};

/**
 * HTML 实体转义，避免第三方返回内容引发 XSS
 */
export const escapeHtml = (str) =>
	String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

/**
 * 带 AbortController 超时控制的 fetch
 */
export const fetchWithTimeout = async (url, options = {}, timeout = 4500) => {
	const controller = new AbortController();
	const externalSignal = options.signal;

	const onExternalAbort = () => controller.abort();
	if (externalSignal) {
		if (externalSignal.aborted) {
			controller.abort();
		} else {
			externalSignal.addEventListener("abort", onExternalAbort, { once: true });
		}
	}

	const timer = setTimeout(() => controller.abort(), timeout);
	try {
		return await fetch(url, {
			...options,
			signal: controller.signal,
		});
	} finally {
		clearTimeout(timer);
		if (externalSignal) {
			externalSignal.removeEventListener("abort", onExternalAbort);
		}
	}
};

/**
 * 带重试和单次超时的异步执行器
 */
export const runWithRetries = async (
	fn,
	{ retries = 2, delayFactor = 400, timeoutPerAttempt = 4500 } = {},
) => {
	let lastErr;
	for (let attempt = 1; attempt <= retries; attempt += 1) {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeoutPerAttempt);
		try {
			const res = await fn({ attempt, signal: controller.signal });
			clearTimeout(timer);
			return res;
		} catch (err) {
			clearTimeout(timer);
			lastErr = err;
			if (attempt < retries) {
				await sleep(delayFactor * attempt);
			}
		}
	}
	throw lastErr;
};

/**
 * 安全的 JSONP 请求（带唯一回调名与超时自动清理）
 */
export const jsonpRequest = ({ urlForCallback, timeout = 5000, signal }) =>
	new Promise((resolve, reject) => {
		const cbName = `__iptest_jsonp_${Date.now()}_${randomString(6)}`;
		const script = document.createElement("script");
		let finished = false;

		const cleanup = ({ removeCallback = true } = {}) => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			if (signal) signal.removeEventListener("abort", onAbort);
			// 超时/中止时若脚本仍在路上，先保留全局回调名到脚本执行或报错后再删，
			// 避免迟到的 JSONP 响应调用已删除的回调导致 Uncaught ReferenceError。
			if (removeCallback) {
				try {
					delete window[cbName];
				} catch {
					window[cbName] = undefined;
				}
			}
			if (script.parentNode) script.parentNode.removeChild(script);
		};

		const onAbort = () => {
			cleanup({ removeCallback: script.parentNode === null });
			reject(new Error("JSONP aborted"));
		};

		const timer = setTimeout(() => {
			cleanup({ removeCallback: script.parentNode === null });
			reject(new Error("JSONP timeout"));
		}, timeout);

		if (signal) {
			if (signal.aborted) {
				onAbort();
				return;
			}
			signal.addEventListener("abort", onAbort, { once: true });
		}

		window[cbName] = (data) => {
			const stillPending = !finished;
			cleanup();
			if (stillPending) resolve(data);
			// 若已超时/中止而脚本迟到到达，回调静默吞掉响应，不再抛 ReferenceError
		};

		const dropCallback = () => {
			if (finished) {
				try { delete window[cbName]; } catch { window[cbName] = undefined; }
			}
		};
		script.onerror = () => {
			cleanup();
			dropCallback();
			reject(new Error("JSONP load failed"));
		};
		script.onload = dropCallback;
		script.async = true;
		script.referrerPolicy = "no-referrer";
		script.src = urlForCallback(cbName);
		document.head.appendChild(script);
	});

/**
 * 隐私脱敏：将 IPv4 / IPv6 优雅打码，便于截图分享
 */
export const maskIpAddress = (ip) => {
	if (!ip || ip === "-" || ip === MESSAGES.LOADING || ip === MESSAGES.ERROR || ip === MESSAGES.NOT_SUPPORTED) {
		return ip;
	}
	if (ip.includes(".")) {
		const parts = ip.split(".");
		if (parts.length === 4) {
			return `${parts[0]}.${parts[1]}.***.***`;
		}
	}
	if (ip.includes(":")) {
		const parts = ip.split(":").filter((p) => p !== "");
		const head = parts.slice(0, 2).join(":");
		return head ? `${head}:****:****` : "****:****";
	}
	return "***.***.***.***";
};

/**
 * 隐私脱敏：隐藏地理位置
 */
export const maskLocation = (location, isDomestic = false) => {
	if (!location || location === "-" || location === MESSAGES.UNKNOWN_LOCATION) {
		return location;
	}
	return isDomestic ? "国内 · 已隐藏归属地" : "已隐藏地理位置";
};

/**
 * 计算数组的中位数（向上取整为整数 ms）
 */
export const median = (values) => {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
		: Math.round(sorted[mid]);
};

/**
 * 全局轻量 Toast 提示（复刻目标站胶囊风格）
 */
let toastTimer = null;
export const showToast = (message) => {
	const el = document.getElementById("app-toast");
	if (!el) return;
	el.textContent = message;
	el.classList.add("is-visible");
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(() => {
		el.classList.remove("is-visible");
	}, 2200);
};

/**
 * 复制文本到剪贴板并弹出提示
 */
export const copyToClipboard = async (text, label = "内容") => {
	if (!text || text === "-" || text === MESSAGES.LOADING || text === MESSAGES.ERROR) return;
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
		} else {
			const textarea = document.createElement("textarea");
			textarea.value = text;
			textarea.style.position = "fixed";
			textarea.style.opacity = "0";
			document.body.appendChild(textarea);
			textarea.select();
			document.execCommand("copy");
			document.body.removeChild(textarea);
		}
		const compact = text.includes("\n") || text.length > 72 ? "" : `：${text}`;
		showToast(`已复制${label}${compact}`);
	} catch {
		showToast("复制失败，请手动选中复制");
	}
};

/**
 * 国家代码转中文简称（常见地区）
 */
const COUNTRY_MAP = {
	CN: "中国",
	HK: "中国香港",
	TW: "中国台湾",
	MO: "中国澳门",
	SG: "新加坡",
	JP: "日本",
	KR: "韩国",
	US: "美国",
	GB: "英国",
	DE: "德国",
	FR: "法国",
	NL: "荷兰",
	CA: "加拿大",
	AU: "澳大利亚",
	RU: "俄罗斯",
	IN: "印度",
	MY: "马来西亚",
	TH: "泰国",
	VN: "越南",
	PH: "菲律宾",
	ID: "印度尼西亚",
	TR: "土耳其",
	CH: "瑞士",
	SE: "瑞典",
	FI: "芬兰",
	IT: "意大利",
	ES: "西班牙",
	PL: "波兰",
	LU: "卢森堡",
	IE: "爱尔兰",
	BR: "巴西",
};

export const formatCountryCode = (code) => {
	if (!code) return "";
	const upper = String(code).trim().toUpperCase();
	return COUNTRY_MAP[upper] ? `${COUNTRY_MAP[upper]} (${upper})` : upper;
};
