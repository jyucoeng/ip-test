/**
 * 叮当 × IP Test — 「网站眼里的你是谁」浏览器指纹与伪装检测引擎（零授权）
 */

import { classifyChineseScript, isMainlandChinaResolver } from "./ai-cf.js?v=c5e60209d6";

const COMMON_TEST_FONTS = [
	"Arial",
	"Helvetica Neue",
	"Times New Roman",
	"Georgia",
	"Courier New",
	"Verdana",
	"Trebuchet MS",
	"Tahoma",
	"Segoe UI",
	"Consolas",
	"Calibri",
	"Cambria",
	"Impact",
	"Comic Sans MS",
	"PingFang SC",
	"Microsoft YaHei",
	"SimSun",
	"SimHei",
	"KaiTi",
	"FangSong",
	"Noto Sans CJK SC",
	"Hiragino Sans GB",
	"Apple Color Emoji",
	"Segoe UI Emoji",
	"SF Pro Text",
	"Roboto",
	"Noto Color Emoji",
	"Liberation Mono",
	"DejaVu Sans",
	"Ubuntu",
	"Menlo",
	"Monaco",
];

// 覆盖 45+ 国家/地区的语言分级与代表时区档案：
// primary 为当地官方/主流语言（0 扣分）；secondary 为合理常见次选/同语系变体/国际英语（轻度扣分）
const COUNTRY_LANG_PROFILES = {
	// 东亚与东南亚
	CN: { nameZh: "中国大陆", nameEn: "Mainland China", repTz: "Asia/Shanghai", primary: ["zh-hans", "zh"], secondary: ["zh-hant", "en"], labelHint: "zh-CN" },
	TW: { nameZh: "中国台湾", nameEn: "Taiwan", repTz: "Asia/Taipei", primary: ["zh-hant"], secondary: ["zh", "zh-hans", "en"], labelHint: "zh-TW / zh / en" },
	HK: { nameZh: "中国香港", nameEn: "Hong Kong", repTz: "Asia/Hong_Kong", primary: ["zh-hant", "en"], secondary: ["zh", "zh-hans"], labelHint: "zh-HK / en" },
	MO: { nameZh: "中国澳门", nameEn: "Macau", repTz: "Asia/Macau", primary: ["zh-hant", "pt", "en"], secondary: ["zh", "zh-hans"], labelHint: "zh-MO / pt / en" },
	SG: { nameZh: "新加坡", nameEn: "Singapore", repTz: "Asia/Singapore", primary: ["en", "zh-hans", "zh", "ms", "ta"], secondary: ["zh-hant"], labelHint: "en / zh-SG / ms / ta" },
	MY: { nameZh: "马来西亚", nameEn: "Malaysia", repTz: "Asia/Kuala_Lumpur", primary: ["ms", "en", "zh-hans", "zh", "zh-hant", "ta"], secondary: [], labelHint: "ms / en / zh" },
	JP: { nameZh: "日本", nameEn: "Japan", repTz: "Asia/Tokyo", primary: ["ja"], secondary: ["en"], labelHint: "ja" },
	KR: { nameZh: "韩国", nameEn: "South Korea", repTz: "Asia/Seoul", primary: ["ko"], secondary: ["en"], labelHint: "ko" },
	TH: { nameZh: "泰国", nameEn: "Thailand", repTz: "Asia/Bangkok", primary: ["th"], secondary: ["en"], labelHint: "th" },
	VN: { nameZh: "越南", nameEn: "Vietnam", repTz: "Asia/Ho_Chi_Minh", primary: ["vi"], secondary: ["en"], labelHint: "vi" },
	PH: { nameZh: "菲律宾", nameEn: "Philippines", repTz: "Asia/Manila", primary: ["en", "tl", "fil"], secondary: ["es"], labelHint: "en / tl" },
	ID: { nameZh: "印度尼西亚", nameEn: "Indonesia", repTz: "Asia/Jakarta", primary: ["id", "jv", "su"], secondary: ["en", "ms"], labelHint: "id" },
	// 南亚、中东与非洲
	IN: { nameZh: "印度", nameEn: "India", repTz: "Asia/Kolkata", primary: ["hi", "en", "bn", "te", "mr", "ta", "ur", "gu", "kn", "ml", "pa", "or", "as"], secondary: [], labelHint: "en / hi" },
	PK: { nameZh: "巴基斯坦", nameEn: "Pakistan", repTz: "Asia/Karachi", primary: ["ur", "en", "pa", "sd", "ps"], secondary: [], labelHint: "ur / en" },
	BD: { nameZh: "孟加拉国", nameEn: "Bangladesh", repTz: "Asia/Dhaka", primary: ["bn", "en"], secondary: [], labelHint: "bn / en" },
	LK: { nameZh: "斯里兰卡", nameEn: "Sri Lanka", repTz: "Asia/Colombo", primary: ["si", "ta", "en"], secondary: [], labelHint: "si / ta / en" },
	AE: { nameZh: "阿联酋", nameEn: "UAE", repTz: "Asia/Dubai", primary: ["ar", "en"], secondary: ["hi", "ur", "tl"], labelHint: "ar / en" },
	SA: { nameZh: "沙特阿拉伯", nameEn: "Saudi Arabia", repTz: "Asia/Riyadh", primary: ["ar"], secondary: ["en"], labelHint: "ar / en" },
	IL: { nameZh: "以色列", nameEn: "Israel", repTz: "Asia/Jerusalem", primary: ["he", "ar", "en"], secondary: ["ru"], labelHint: "he / en" },
	TR: { nameZh: "土耳其", nameEn: "Turkey", repTz: "Europe/Istanbul", primary: ["tr"], secondary: ["en"], labelHint: "tr" },
	ZA: { nameZh: "南非", nameEn: "South Africa", repTz: "Africa/Johannesburg", primary: ["en", "af", "zu", "xh", "st", "tn"], secondary: [], labelHint: "en / af" },
	NG: { nameZh: "尼日利亚", nameEn: "Nigeria", repTz: "Africa/Lagos", primary: ["en", "ha", "yo", "ig"], secondary: [], labelHint: "en" },
	EG: { nameZh: "埃及", nameEn: "Egypt", repTz: "Africa/Cairo", primary: ["ar"], secondary: ["en"], labelHint: "ar" },
	// 美洲与大洋洲
	US: { nameZh: "美国", nameEn: "United States", repTz: "America/New_York", primary: ["en"], secondary: ["es"], labelHint: "en-US" },
	CA: { nameZh: "加拿大", nameEn: "Canada", repTz: "America/Toronto", primary: ["en", "fr"], secondary: [], labelHint: "en / fr" },
	MX: { nameZh: "墨西哥", nameEn: "Mexico", repTz: "America/Mexico_City", primary: ["es"], secondary: ["en"], labelHint: "es-MX" },
	BR: { nameZh: "巴西", nameEn: "Brazil", repTz: "America/Sao_Paulo", primary: ["pt"], secondary: ["en", "es"], labelHint: "pt-BR" },
	AR: { nameZh: "阿根廷", nameEn: "Argentina", repTz: "America/Argentina/Buenos_Aires", primary: ["es"], secondary: ["en"], labelHint: "es-AR" },
	CL: { nameZh: "智利", nameEn: "Chile", repTz: "America/Santiago", primary: ["es"], secondary: ["en"], labelHint: "es-CL" },
	CO: { nameZh: "哥伦比亚", nameEn: "Colombia", repTz: "America/Bogota", primary: ["es"], secondary: ["en"], labelHint: "es-CO" },
	PE: { nameZh: "秘鲁", nameEn: "Peru", repTz: "America/Lima", primary: ["es"], secondary: ["en"], labelHint: "es-PE" },
	AU: { nameZh: "澳大利亚", nameEn: "Australia", repTz: "Australia/Sydney", primary: ["en"], secondary: [], labelHint: "en-AU" },
	NZ: { nameZh: "新西兰", nameEn: "New Zealand", repTz: "Pacific/Auckland", primary: ["en", "mi"], secondary: [], labelHint: "en-NZ" },
	// 欧洲
	GB: { nameZh: "英国", nameEn: "United Kingdom", repTz: "Europe/London", primary: ["en"], secondary: [], labelHint: "en-GB" },
	IE: { nameZh: "爱尔兰", nameEn: "Ireland", repTz: "Europe/Dublin", primary: ["en", "ga"], secondary: [], labelHint: "en-IE" },
	DE: { nameZh: "德国", nameEn: "Germany", repTz: "Europe/Berlin", primary: ["de"], secondary: ["en"], labelHint: "de" },
	AT: { nameZh: "奥地利", nameEn: "Austria", repTz: "Europe/Vienna", primary: ["de"], secondary: ["en"], labelHint: "de-AT" },
	CH: { nameZh: "瑞士", nameEn: "Switzerland", repTz: "Europe/Zurich", primary: ["de", "fr", "it", "rm"], secondary: ["en"], labelHint: "de / fr / it" },
	FR: { nameZh: "法国", nameEn: "France", repTz: "Europe/Paris", primary: ["fr"], secondary: ["en"], labelHint: "fr" },
	BE: { nameZh: "比利时", nameEn: "Belgium", repTz: "Europe/Brussels", primary: ["nl", "fr", "de"], secondary: ["en"], labelHint: "nl / fr" },
	NL: { nameZh: "荷兰", nameEn: "Netherlands", repTz: "Europe/Amsterdam", primary: ["nl"], secondary: ["en"], labelHint: "nl / en" },
	SE: { nameZh: "瑞典", nameEn: "Sweden", repTz: "Europe/Stockholm", primary: ["sv"], secondary: ["en"], labelHint: "sv / en" },
	NO: { nameZh: "挪威", nameEn: "Norway", repTz: "Europe/Oslo", primary: ["no", "nb", "nn"], secondary: ["en"], labelHint: "no / en" },
	DK: { nameZh: "丹麦", nameEn: "Denmark", repTz: "Europe/Copenhagen", primary: ["da"], secondary: ["en"], labelHint: "da / en" },
	FI: { nameZh: "芬兰", nameEn: "Finland", repTz: "Europe/Helsinki", primary: ["fi", "sv"], secondary: ["en"], labelHint: "fi / sv" },
	IT: { nameZh: "意大利", nameEn: "Italy", repTz: "Europe/Rome", primary: ["it"], secondary: ["en"], labelHint: "it" },
	ES: { nameZh: "西班牙", nameEn: "Spain", repTz: "Europe/Madrid", primary: ["es", "ca", "gl", "eu"], secondary: ["en"], labelHint: "es" },
	PT: { nameZh: "葡萄牙", nameEn: "Portugal", repTz: "Europe/Lisbon", primary: ["pt"], secondary: ["en"], labelHint: "pt-PT" },
	PL: { nameZh: "波兰", nameEn: "Poland", repTz: "Europe/Warsaw", primary: ["pl"], secondary: ["en"], labelHint: "pl" },
	CZ: { nameZh: "捷克", nameEn: "Czechia", repTz: "Europe/Prague", primary: ["cs", "sk"], secondary: ["en"], labelHint: "cs" },
	HU: { nameZh: "匈牙利", nameEn: "Hungary", repTz: "Europe/Budapest", primary: ["hu"], secondary: ["en"], labelHint: "hu" },
	RO: { nameZh: "罗马尼亚", nameEn: "Romania", repTz: "Europe/Bucharest", primary: ["ro"], secondary: ["en"], labelHint: "ro" },
	GR: { nameZh: "希腊", nameEn: "Greece", repTz: "Europe/Athens", primary: ["el"], secondary: ["en"], labelHint: "el" },
	UA: { nameZh: "乌克兰", nameEn: "Ukraine", repTz: "Europe/Kyiv", primary: ["uk", "ru"], secondary: ["en"], labelHint: "uk / ru" },
	RU: { nameZh: "俄罗斯", nameEn: "Russia", repTz: "Europe/Moscow", primary: ["ru"], secondary: ["en"], labelHint: "ru" },
};

const COUNTRY_DEMONYM = {
	SG: { zh: "新加坡人", en: "visitor from Singapore", nameZh: "新加坡", nameEn: "Singapore" },
	US: { zh: "美国人", en: "visitor from the United States", nameZh: "美国", nameEn: "United States" },
	CN: { zh: "中国大陆用户", en: "visitor from Mainland China", nameZh: "中国大陆", nameEn: "Mainland China" },
	HK: { zh: "中国香港访客", en: "visitor from Hong Kong", nameZh: "中国香港", nameEn: "Hong Kong" },
	TW: { zh: "中国台湾访客", en: "visitor from Taiwan", nameZh: "中国台湾", nameEn: "Taiwan" },
	MO: { zh: "中国澳门访客", en: "visitor from Macau", nameZh: "中国澳门", nameEn: "Macau" },
	JP: { zh: "日本人", en: "visitor from Japan", nameZh: "日本", nameEn: "Japan" },
	KR: { zh: "韩国人", en: "visitor from South Korea", nameZh: "韩国", nameEn: "South Korea" },
	GB: { zh: "英国人", en: "visitor from the UK", nameZh: "英国", nameEn: "United Kingdom" },
	DE: { zh: "德国人", en: "visitor from Germany", nameZh: "德国", nameEn: "Germany" },
	FR: { zh: "法国人", en: "visitor from France", nameZh: "法国", nameEn: "France" },
	NL: { zh: "荷兰人", en: "visitor from the Netherlands", nameZh: "荷兰", nameEn: "Netherlands" },
	CA: { zh: "加拿大人", en: "visitor from Canada", nameZh: "加拿大", nameEn: "Canada" },
	AU: { zh: "澳大利亚人", en: "visitor from Australia", nameZh: "澳大利亚", nameEn: "Australia" },
	NZ: { zh: "新西兰人", en: "visitor from New Zealand", nameZh: "新西兰", nameEn: "New Zealand" },
	MY: { zh: "马来西亚人", en: "visitor from Malaysia", nameZh: "马来西亚", nameEn: "Malaysia" },
	TH: { zh: "泰国人", en: "visitor from Thailand", nameZh: "泰国", nameEn: "Thailand" },
	VN: { zh: "越南人", en: "visitor from Vietnam", nameZh: "越南", nameEn: "Vietnam" },
	IN: { zh: "印度人", en: "visitor from India", nameZh: "印度", nameEn: "India" },
	RU: { zh: "俄罗斯人", en: "visitor from Russia", nameZh: "俄罗斯", nameEn: "Russia" },
	BR: { zh: "巴西人", en: "visitor from Brazil", nameZh: "巴西", nameEn: "Brazil" },
	CH: { zh: "瑞士人", en: "visitor from Switzerland", nameZh: "瑞士", nameEn: "Switzerland" },
	SE: { zh: "瑞典人", en: "visitor from Sweden", nameZh: "瑞典", nameEn: "Sweden" },
	IE: { zh: "爱尔兰人", en: "visitor from Ireland", nameZh: "爱尔兰", nameEn: "Ireland" },
	IT: { zh: "意大利人", en: "visitor from Italy", nameZh: "意大利", nameEn: "Italy" },
	ES: { zh: "西班牙人", en: "visitor from Spain", nameZh: "西班牙", nameEn: "Spain" },
	PL: { zh: "波兰人", en: "visitor from Poland", nameZh: "波兰", nameEn: "Poland" },
	UA: { zh: "乌克兰人", en: "visitor from Ukraine", nameZh: "乌克兰", nameEn: "Ukraine" },
	TR: { zh: "土耳其人", en: "visitor from Turkey", nameZh: "土耳其", nameEn: "Turkey" },
	AE: { zh: "阿联酋访客", en: "visitor from UAE", nameZh: "阿联酋", nameEn: "UAE" },
	ID: { zh: "印尼人", en: "visitor from Indonesia", nameZh: "印度尼西亚", nameEn: "Indonesia" },
	PH: { zh: "菲律宾人", en: "visitor from the Philippines", nameZh: "菲律宾", nameEn: "Philippines" },
};

const TZ_EXACT_COUNTRY = {
	"Asia/Singapore": "SG",
	"Asia/Shanghai": "CN",
	"Asia/Chongqing": "CN",
	"Asia/Urumqi": "CN",
	"Asia/Harbin": "CN",
	"Asia/Kashgar": "CN",
	"Asia/Hong_Kong": "HK",
	"Asia/Taipei": "TW",
	"Asia/Macau": "MO",
	"Asia/Macao": "MO",
	"Asia/Tokyo": "JP",
	"Asia/Seoul": "KR",
	"Asia/Kuala_Lumpur": "MY",
	"Asia/Kuching": "MY",
	"Asia/Bangkok": "TH",
	"Asia/Ho_Chi_Minh": "VN",
	"Asia/Saigon": "VN",
	"Asia/Kolkata": "IN",
	"Asia/Calcutta": "IN",
	"Asia/Karachi": "PK",
	"Asia/Dhaka": "BD",
	"Asia/Colombo": "LK",
	"Asia/Jakarta": "ID",
	"Asia/Makassar": "ID",
	"Asia/Ujung_Pandang": "ID",
	"Asia/Jayapura": "ID",
	"Asia/Manila": "PH",
	"Asia/Dubai": "AE",
	"Asia/Riyadh": "SA",
	"Asia/Jerusalem": "IL",
	"Asia/Tel_Aviv": "IL",
	"Africa/Johannesburg": "ZA",
	"Africa/Lagos": "NG",
	"Africa/Cairo": "EG",
	"Europe/London": "GB",
	"Europe/Berlin": "DE",
	"Europe/Busingen": "DE",
	"Europe/Vienna": "AT",
	"Europe/Paris": "FR",
	"Europe/Brussels": "BE",
	"Europe/Amsterdam": "NL",
	"Europe/Zurich": "CH",
	"Europe/Stockholm": "SE",
	"Europe/Oslo": "NO",
	"Europe/Copenhagen": "DK",
	"Europe/Helsinki": "FI",
	"Europe/Dublin": "IE",
	"Europe/Rome": "IT",
	"Europe/Madrid": "ES",
	"Europe/Lisbon": "PT",
	"Europe/Warsaw": "PL",
	"Europe/Prague": "CZ",
	"Europe/Budapest": "HU",
	"Europe/Bucharest": "RO",
	"Europe/Athens": "GR",
	"Europe/Moscow": "RU",
	"Asia/Yekaterinburg": "RU",
	"Asia/Novosibirsk": "RU",
	"Asia/Vladivostok": "RU",
	"Europe/Istanbul": "TR",
	"Europe/Kyiv": "UA",
	"Europe/Kiev": "UA",
	"America/Toronto": "CA",
	"America/Vancouver": "CA",
	"America/Montreal": "CA",
	"America/Edmonton": "CA",
	"America/Winnipeg": "CA",
	"America/Halifax": "CA",
	"America/Regina": "CA",
	"America/St_Johns": "CA",
	"America/Moncton": "CA",
	"America/Whitehorse": "CA",
	"America/Yellowknife": "CA",
	"America/Iqaluit": "CA",
	"America/New_York": "US",
	"America/Los_Angeles": "US",
	"America/Chicago": "US",
	"America/Denver": "US",
	"America/Phoenix": "US",
	"America/Anchorage": "US",
	"America/Detroit": "US",
	"America/Boise": "US",
	"America/Menominee": "US",
	"America/Juneau": "US",
	"America/Sitka": "US",
	"America/Nome": "US",
	"America/Adak": "US",
	"America/Yakutat": "US",
	"America/Metlakatla": "US",
	"Pacific/Honolulu": "US",
	"America/Mexico_City": "MX",
	"America/Monterrey": "MX",
	"America/Tijuana": "MX",
	"America/Cancun": "MX",
	"America/Sao_Paulo": "BR",
	"America/Fortaleza": "BR",
	"America/Manaus": "BR",
	"America/Buenos_Aires": "AR",
	"America/Santiago": "CL",
	"America/Bogota": "CO",
	"America/Lima": "PE",
	"Pacific/Auckland": "NZ",
};

function inferCountryByTz(tz) {
	const s = String(tz || "").trim();
	if (!s || s === "-") return "";
	if (TZ_EXACT_COUNTRY[s]) return TZ_EXACT_COUNTRY[s];
	if (s.startsWith("Australia/")) return "AU";
	if (
		s.startsWith("US/") ||
		s.startsWith("America/Indiana/") ||
		s.startsWith("America/Kentucky/") ||
		s.startsWith("America/North_Dakota/")
	) {
		return "US";
	}
	if (s.startsWith("Canada/")) return "CA";
	if (s.startsWith("Mexico/")) return "MX";
	if (s.startsWith("Brazil/")) return "BR";
	if (s.startsWith("America/Argentina/")) return "AR";
	return "";
}

// 各国/地区代表性 IANA 时区映射（用于判断"同 UTC 偏移不同城市"与"跨时区"）
const COUNTRY_REP_TZ = {
	CN: ["Asia/Shanghai"],
	HK: ["Asia/Hong_Kong"],
	TW: ["Asia/Taipei"],
	MO: ["Asia/Macau"],
	SG: ["Asia/Singapore"],
	MY: ["Asia/Kuala_Lumpur"],
	PH: ["Asia/Manila"],
	JP: ["Asia/Tokyo"],
	KR: ["Asia/Seoul"],
	TH: ["Asia/Bangkok"],
	VN: ["Asia/Ho_Chi_Minh"],
	ID: ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"],
	IN: ["Asia/Kolkata"],
	PK: ["Asia/Karachi"],
	BD: ["Asia/Dhaka"],
	LK: ["Asia/Colombo"],
	AE: ["Asia/Dubai"],
	SA: ["Asia/Riyadh"],
	IL: ["Asia/Jerusalem"],
	ZA: ["Africa/Johannesburg"],
	NG: ["Africa/Lagos"],
	EG: ["Africa/Cairo"],
	GB: ["Europe/London"],
	IE: ["Europe/Dublin"],
	DE: ["Europe/Berlin"],
	AT: ["Europe/Vienna"],
	FR: ["Europe/Paris"],
	BE: ["Europe/Brussels"],
	NL: ["Europe/Amsterdam"],
	CH: ["Europe/Zurich"],
	SE: ["Europe/Stockholm"],
	NO: ["Europe/Oslo"],
	DK: ["Europe/Copenhagen"],
	FI: ["Europe/Helsinki"],
	IT: ["Europe/Rome"],
	ES: ["Europe/Madrid"],
	PT: ["Europe/Lisbon"],
	PL: ["Europe/Warsaw"],
	CZ: ["Europe/Prague"],
	HU: ["Europe/Budapest"],
	RO: ["Europe/Bucharest"],
	GR: ["Europe/Athens"],
	RU: ["Europe/Moscow", "Asia/Yekaterinburg", "Asia/Novosibirsk", "Asia/Vladivostok"],
	TR: ["Europe/Istanbul"],
	UA: ["Europe/Kyiv"],
	US: [
		"America/New_York",
		"America/Chicago",
		"America/Denver",
		"America/Phoenix",
		"America/Los_Angeles",
		"America/Anchorage",
		"Pacific/Honolulu",
	],
	CA: ["America/Halifax", "America/Toronto", "America/Winnipeg", "America/Edmonton", "America/Vancouver"],
	MX: ["America/Mexico_City", "America/Monterrey", "America/Tijuana"],
	BR: ["America/Sao_Paulo"],
	AR: ["America/Argentina/Buenos_Aires"],
	CL: ["America/Santiago"],
	CO: ["America/Bogota"],
	PE: ["America/Lima"],
	AU: ["Australia/Sydney", "Australia/Brisbane", "Australia/Adelaide", "Australia/Perth"],
	NZ: ["Pacific/Auckland"],
};

/**
 * 获取指定 IANA 时区相对 UTC 的当前偏移分钟数；失败返回 null
 */
function getTzOffsetMinutes(tz, date = new Date()) {
	const s = String(tz || "").trim();
	if (!s || s === "-") return null;
	try {
		const parts = new Intl.DateTimeFormat("en-US", { timeZone: s, timeZoneName: "longOffset" }).formatToParts(date);
		const tzName = parts.find((p) => p.type === "timeZoneName")?.value || "";
		if (tzName === "GMT" || tzName === "UTC") return 0;
		const m = tzName.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
		if (m) {
			const sign = m[1] === "-" ? -1 : 1;
			return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
		}
	} catch {
		return null;
	}
	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone: s,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		}).formatToParts(date);
		const getNum = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
		const tzUtcMs = Date.UTC(
			getNum("year"),
			getNum("month") - 1,
			getNum("day"),
			getNum("hour") % 24,
			getNum("minute"),
			getNum("second"),
		);
		const utcMs = Date.UTC(
			date.getUTCFullYear(),
			date.getUTCMonth(),
			date.getUTCDate(),
			date.getUTCHours(),
			date.getUTCMinutes(),
			date.getUTCSeconds(),
		);
		return Math.round((tzUtcMs - utcMs) / 60000);
	} catch {
		return null;
	}
}

/**
 * 判断系统时区与目标国家/地区的关系：exact(精确同区) / same_offset(同 UTC 偏移不同城市) / cross(跨时区) / unknown
 */
export function classifyTzRelation(tz, cc) {
	const tzStr = String(tz || "").trim();
	const code = String(cc || "").trim().toUpperCase();
	if (!tzStr || tzStr === "-" || !code) return "unknown";
	if (inferCountryByTz(tzStr) === code) return "exact";
	const repTzs = COUNTRY_REP_TZ[code];
	if (!repTzs) return "unknown";
	const tzOffset = getTzOffsetMinutes(tzStr);
	if (tzOffset === null) return "unknown";
	for (const rep of repTzs) {
		const repOffset = getTzOffsetMinutes(rep);
		if (repOffset !== null && repOffset === tzOffset) return "same_offset";
	}
	return "cross";
}

/**
 * 渲染轻量内联 SVG 彩色国旗/地区旗帜（避免 Windows Chrome 将字母国旗渲染为黑白字母）
 */
export function renderCountryFlagSvg(countryCode) {
	const cc = String(countryCode || "").trim().toUpperCase();
	if (!cc) return "";
	let inner = "";
	switch (cc) {
		case "SG":
			inner = `<rect width="24" height="8" fill="#EF3340"/><rect y="8" width="24" height="8" fill="#FFFFFF"/><circle cx="6.2" cy="4" r="2.7" fill="#FFFFFF"/><circle cx="7.2" cy="4" r="2.2" fill="#EF3340"/><circle cx="8.6" cy="3" r="0.45" fill="#FFFFFF"/><circle cx="9.6" cy="4" r="0.45" fill="#FFFFFF"/><circle cx="8.6" cy="5.1" r="0.45" fill="#FFFFFF"/><circle cx="7.4" cy="4.8" r="0.45" fill="#FFFFFF"/>`;
			break;
		case "US":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><path d="M0 0h24v2.3H0zm0 4.6h24v2.3H0zm0 4.6h24v2.3H0zm0 4.6h24V16H0z" fill="#B22234"/><rect width="10.5" height="9.2" fill="#3C3B6E"/><circle cx="2.5" cy="2.3" r="0.55" fill="#FFFFFF"/><circle cx="5.2" cy="2.3" r="0.55" fill="#FFFFFF"/><circle cx="7.9" cy="2.3" r="0.55" fill="#FFFFFF"/><circle cx="3.8" cy="4.6" r="0.55" fill="#FFFFFF"/><circle cx="6.5" cy="4.6" r="0.55" fill="#FFFFFF"/><circle cx="2.5" cy="6.9" r="0.55" fill="#FFFFFF"/><circle cx="5.2" cy="6.9" r="0.55" fill="#FFFFFF"/><circle cx="7.9" cy="6.9" r="0.55" fill="#FFFFFF"/>`;
			break;
		case "CN":
			inner = `<rect width="24" height="16" fill="#DE2910"/><polygon points="4.6,2.1 5.3,4.2 7.5,4.2 5.7,5.4 6.4,7.5 4.6,6.2 2.8,7.5 3.5,5.4 1.7,4.2 3.9,4.2" fill="#FFDE00"/><circle cx="9.2" cy="2.2" r="0.55" fill="#FFDE00"/><circle cx="10.4" cy="3.8" r="0.55" fill="#FFDE00"/><circle cx="10.3" cy="5.7" r="0.55" fill="#FFDE00"/><circle cx="9.0" cy="7.1" r="0.55" fill="#FFDE00"/>`;
			break;
		case "HK":
			inner = `<rect width="24" height="16" fill="#DE2910"/><circle cx="12" cy="8" r="3.6" fill="none" stroke="#FFFFFF" stroke-width="1.3"/><circle cx="12" cy="5.3" r="1.15" fill="#FFFFFF"/><circle cx="14.5" cy="7.2" r="1.15" fill="#FFFFFF"/><circle cx="13.6" cy="10.1" r="1.15" fill="#FFFFFF"/><circle cx="10.4" cy="10.1" r="1.15" fill="#FFFFFF"/><circle cx="9.5" cy="7.2" r="1.15" fill="#FFFFFF"/>`;
			break;
		case "TW":
			inner = `<rect width="24" height="16" fill="#FE0000"/><rect width="12" height="8.6" fill="#000095"/><circle cx="6" cy="4.3" r="2.1" fill="#FFFFFF"/><circle cx="6" cy="4.3" r="1.45" fill="#000095"/><circle cx="6" cy="4.3" r="1.1" fill="#FFFFFF"/>`;
			break;
		case "MO":
			inner = `<rect width="24" height="16" fill="#00785E"/><circle cx="12" cy="9" r="3" fill="#FFFFFF"/><path d="M9.5 11.4c1.6.7 3.4.7 5 0" stroke="#F8D210" stroke-width="1.1" fill="none"/><circle cx="12" cy="3.6" r="0.8" fill="#F8D210"/>`;
			break;
		case "JP":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><circle cx="12" cy="8" r="4.3" fill="#BC002D"/>`;
			break;
		case "KR":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><path d="M12 4.2a3.8 3.8 0 0 1 0 7.6 1.9 1.9 0 0 1 0-3.8 1.9 1.9 0 0 0 0-3.8z" fill="#CD2E3A"/><path d="M12 11.8a3.8 3.8 0 0 1 0-7.6 1.9 1.9 0 0 0 0 3.8 1.9 1.9 0 0 1 0 3.8z" fill="#0047A0"/><path d="M3.5 4.2l2.6-1.8M4.2 5.2l2.6-1.8M17.2 2.4l2.6 1.8M16.5 3.4l2.6 1.8M3.5 11.8l2.6 1.8M17.2 13.6l2.6-1.8" stroke="#111827" stroke-width="1"/>`;
			break;
		case "GB":
			inner = `<rect width="24" height="16" fill="#012169"/><path d="M0 0l24 16M24 0L0 16" stroke="#FFFFFF" stroke-width="2.6"/><path d="M0 0l24 16M24 0L0 16" stroke="#C8102E" stroke-width="1.3"/><path d="M12 0v16M0 8h24" stroke="#FFFFFF" stroke-width="4.2"/><path d="M12 0v16M0 8h24" stroke="#C8102E" stroke-width="2.4"/>`;
			break;
		case "DE":
			inner = `<rect width="24" height="5.34" fill="#111111"/><rect y="5.33" width="24" height="5.34" fill="#DD0000"/><rect y="10.66" width="24" height="5.34" fill="#FFCE00"/>`;
			break;
		case "FR":
			inner = `<rect width="8" height="16" fill="#0055A4"/><rect x="8" width="8" height="16" fill="#FFFFFF"/><rect x="16" width="8" height="16" fill="#EF4135"/>`;
			break;
		case "NL":
			inner = `<rect width="24" height="5.34" fill="#AE1C28"/><rect y="5.33" width="24" height="5.34" fill="#FFFFFF"/><rect y="10.66" width="24" height="5.34" fill="#21468B"/>`;
			break;
		case "CA":
			inner = `<rect width="6" height="16" fill="#FF0000"/><rect x="6" width="12" height="16" fill="#FFFFFF"/><rect x="18" width="6" height="16" fill="#FF0000"/><polygon points="12,3.4 13.1,6.4 15.6,5.8 14.1,8.3 15.4,9.6 12.6,9.4 12.6,12.4 11.4,12.4 11.4,9.4 8.6,9.6 9.9,8.3 8.4,5.8 10.9,6.4" fill="#FF0000"/>`;
			break;
		case "AU":
			inner = `<rect width="24" height="16" fill="#00008B"/><rect width="10.5" height="8" fill="#012169"/><path d="M5.25 0v8M0 4h10.5" stroke="#FFFFFF" stroke-width="2"/><path d="M5.25 0v8M0 4h10.5" stroke="#C8102E" stroke-width="1"/><circle cx="17.5" cy="4.2" r="0.8" fill="#FFFFFF"/><circle cx="20.2" cy="7" r="0.8" fill="#FFFFFF"/><circle cx="15.2" cy="7.5" r="0.8" fill="#FFFFFF"/><circle cx="17.8" cy="11.4" r="0.9" fill="#FFFFFF"/><circle cx="5.2" cy="12" r="1.2" fill="#FFFFFF"/>`;
			break;
		case "NZ":
			inner = `<rect width="24" height="16" fill="#00247D"/><path d="M5.25 0v8M0 4h10.5" stroke="#FFFFFF" stroke-width="2"/><path d="M5.25 0v8M0 4h10.5" stroke="#CC142B" stroke-width="1"/><circle cx="18" cy="4" r="0.9" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/><circle cx="20.5" cy="7" r="0.9" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/><circle cx="15.5" cy="7.4" r="0.9" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/><circle cx="18" cy="11.6" r="1" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/>`;
			break;
		case "MY":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><path d="M0 0h24v2.3H0zm0 4.6h24v2.3H0zm0 4.6h24v2.3H0zm0 4.6h24V16H0z" fill="#CC0001"/><rect width="11.5" height="8.5" fill="#010066"/><circle cx="5.2" cy="4.2" r="2.2" fill="#FFCC00"/><circle cx="6.1" cy="4.2" r="1.8" fill="#010066"/><circle cx="8.1" cy="4.2" r="1.1" fill="#FFCC00"/>`;
			break;
		case "TH":
			inner = `<rect width="24" height="2.7" fill="#A51931"/><rect y="2.7" width="24" height="2.6" fill="#F4F5F8"/><rect y="5.3" width="24" height="5.4" fill="#2D2A4A"/><rect y="10.7" width="24" height="2.6" fill="#F4F5F8"/><rect y="13.3" width="24" height="2.7" fill="#A51931"/>`;
			break;
		case "VN":
			inner = `<rect width="24" height="16" fill="#DA251D"/><polygon points="12,3.4 13.1,6.6 16.5,6.6 13.8,8.6 14.8,11.8 12,9.8 9.2,11.8 10.2,8.6 7.5,6.6 10.9,6.6" fill="#FFFF00"/>`;
			break;
		case "IN":
			inner = `<rect width="24" height="5.34" fill="#FF9933"/><rect y="5.33" width="24" height="5.34" fill="#FFFFFF"/><rect y="10.66" width="24" height="5.34" fill="#138808"/><circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" stroke-width="0.8"/>`;
			break;
		case "RU":
			inner = `<rect width="24" height="5.34" fill="#FFFFFF"/><rect y="5.33" width="24" height="5.34" fill="#0039A6"/><rect y="10.66" width="24" height="5.34" fill="#D52B1E"/>`;
			break;
		case "BR":
			inner = `<rect width="24" height="16" fill="#009C3B"/><polygon points="12,2.2 21.2,8 12,13.8 2.8,8" fill="#FFDF00"/><circle cx="12" cy="8" r="3" fill="#002776"/>`;
			break;
		case "CH":
			inner = `<rect width="24" height="16" fill="#D52B1E"/><rect x="10.2" y="3.5" width="3.6" height="9" fill="#FFFFFF"/><rect x="7.5" y="6.2" width="9" height="3.6" fill="#FFFFFF"/>`;
			break;
		case "SE":
			inner = `<rect width="24" height="16" fill="#006AA7"/><rect x="7" width="3" height="16" fill="#FECC00"/><rect y="6.5" width="24" height="3" fill="#FECC00"/>`;
			break;
		case "IE":
			inner = `<rect width="8" height="16" fill="#169B62"/><rect x="8" width="8" height="16" fill="#FFFFFF"/><rect x="16" width="8" height="16" fill="#FF883E"/>`;
			break;
		case "IT":
			inner = `<rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#FFFFFF"/><rect x="16" width="8" height="16" fill="#CE2B37"/>`;
			break;
		case "ES":
			inner = `<rect width="24" height="4" fill="#AA151B"/><rect y="4" width="24" height="8" fill="#F1BF00"/><rect y="12" width="24" height="4" fill="#AA151B"/><rect x="5" y="6" width="3" height="4" rx="1" fill="#AA151B"/>`;
			break;
		case "PL":
			inner = `<rect width="24" height="8" fill="#FFFFFF"/><rect y="8" width="24" height="8" fill="#DC143C"/>`;
			break;
		case "UA":
			inner = `<rect width="24" height="8" fill="#005BBB"/><rect y="8" width="24" height="8" fill="#FFD500"/>`;
			break;
		case "TR":
			inner = `<rect width="24" height="16" fill="#E30A17"/><circle cx="9.6" cy="8" r="3.6" fill="#FFFFFF"/><circle cx="10.8" cy="8" r="2.9" fill="#E30A17"/><polygon points="15.2,6.2 15.8,7.6 17.3,7.6 16.1,8.5 16.5,9.9 15.2,9 13.9,9.9 14.3,8.5 13.1,7.6 14.6,7.6" fill="#FFFFFF"/>`;
			break;
		case "AE":
			inner = `<rect x="6" width="18" height="5.34" fill="#00732F"/><rect x="6" y="5.33" width="18" height="5.34" fill="#FFFFFF"/><rect x="6" y="10.66" width="18" height="5.34" fill="#111111"/><rect width="6" height="16" fill="#FF0000"/>`;
			break;
		case "ID":
			inner = `<rect width="24" height="8" fill="#CE1126"/><rect y="8" width="24" height="8" fill="#FFFFFF"/>`;
			break;
		case "PH":
			inner = `<rect width="24" height="8" fill="#0038A8"/><rect y="8" width="24" height="8" fill="#CE1126"/><polygon points="0,0 10.5,8 0,16" fill="#FFFFFF"/><circle cx="3.8" cy="8" r="1.6" fill="#FCD116"/>`;
			break;
		case "BE":
			inner = `<rect width="8" height="16" fill="#111111"/><rect x="8" width="8" height="16" fill="#FAE042"/><rect x="16" width="8" height="16" fill="#ED2939"/>`;
			break;
		case "FI":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><rect x="6.5" width="3.5" height="16" fill="#003580"/><rect y="6.2" width="24" height="3.6" fill="#003580"/>`;
			break;
		case "NO":
			inner = `<rect width="24" height="16" fill="#BA0C2F"/><rect x="6" width="4.4" height="16" fill="#FFFFFF"/><rect y="5.8" width="24" height="4.4" fill="#FFFFFF"/><rect x="7" width="2.4" height="16" fill="#00205B"/><rect y="6.8" width="24" height="2.4" fill="#00205B"/>`;
			break;
		case "DK":
			inner = `<rect width="24" height="16" fill="#C60C30"/><rect x="6.5" width="3" height="16" fill="#FFFFFF"/><rect y="6.5" width="24" height="3" fill="#FFFFFF"/>`;
			break;
		case "AT":
			inner = `<rect width="24" height="5.34" fill="#ED2939"/><rect y="5.33" width="24" height="5.34" fill="#FFFFFF"/><rect y="10.66" width="24" height="5.34" fill="#ED2939"/>`;
			break;
		case "MX":
			inner = `<rect width="8" height="16" fill="#006847"/><rect x="8" width="8" height="16" fill="#FFFFFF"/><rect x="16" width="8" height="16" fill="#CE1126"/><circle cx="12" cy="8" r="2.1" fill="#8B5A2B"/>`;
			break;
		case "CL":
			inner = `<rect width="24" height="8" fill="#FFFFFF"/><rect y="8" width="24" height="8" fill="#D52B1E"/><rect width="9" height="8" fill="#0039A6"/><polygon points="4.5,1.8 5.1,3.5 6.9,3.5 5.4,4.5 6,6.2 4.5,5.2 3,6.2 3.6,4.5 2.1,3.5 3.9,3.5" fill="#FFFFFF"/>`;
			break;
		case "IL":
			inner = `<rect width="24" height="16" fill="#FFFFFF"/><rect y="1.6" width="24" height="2.2" fill="#0038B8"/><rect y="12.2" width="24" height="2.2" fill="#0038B8"/><polygon points="12,4.8 14.5,9.3 9.5,9.3" fill="none" stroke="#0038B8" stroke-width="0.9"/><polygon points="12,11.2 14.5,6.7 9.5,6.7" fill="none" stroke="#0038B8" stroke-width="0.9"/>`;
			break;
		case "QA":
			inner = `<rect width="24" height="16" fill="#8D1B3D"/><polygon points="0,0 7,0 9,1.3 7,2.6 9,3.9 7,5.2 9,6.5 7,7.8 9,9.1 7,10.4 9,11.7 7,13 9,14.3 7,16 0,16" fill="#FFFFFF"/>`;
			break;
		case "SA":
			inner = `<rect width="24" height="16" fill="#006C35"/><line x1="6" y1="7" x2="18" y2="7" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round"/><line x1="7" y1="10.4" x2="17" y2="10.4" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round"/>`;
			break;
		case "ZA":
			inner = `<rect width="24" height="5.34" fill="#E03C31"/><rect y="10.66" width="24" height="5.34" fill="#001489"/><polygon points="0,0 11,8 0,16" fill="#111111"/><polyline points="0,1.5 9,8 24,8" fill="none" stroke="#FFFFFF" stroke-width="3.2"/><polyline points="0,14.5 9,8" fill="none" stroke="#FFFFFF" stroke-width="3.2"/><polyline points="0,1.5 9,8 24,8" fill="none" stroke="#007749" stroke-width="2"/><polyline points="0,14.5 9,8" fill="none" stroke="#007749" stroke-width="2"/>`;
			break;
		default:
			return `<span class="inline-flag-fallback" aria-hidden="true">${escStory(cc.slice(0, 2))}</span>`;
	}
	return `<span class="inline-flag-svg" aria-hidden="true"><svg viewBox="0 0 24 16" width="18" height="12">${inner}</svg></span>`;
}

/**
 * 渲染操作系统彩色内联 SVG 标志（Android 绿色小机器人 / Windows 四格窗 / Apple / Linux 等）
 */
export function renderOsIconSvg(osName) {
	const raw = String(osName || "").trim();
	const low = raw.toLowerCase();
	if (/android/.test(low)) {
		return `<span class="inline-os-svg is-android" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M7.8 4.4L6.2 2.1M16.2 4.4l1.6-2.3" stroke="#3DDC84" stroke-width="1.8" stroke-linecap="round"/><path d="M5 13.2a7 7 0 0 1 14 0v1.2H5v-1.2z" fill="#3DDC84"/><circle cx="9.2" cy="10.6" r="1.05" fill="#FFFFFF"/><circle cx="14.8" cy="10.6" r="1.05" fill="#FFFFFF"/><rect x="6.5" y="15.3" width="11" height="5.4" rx="2" fill="#3DDC84"/><rect x="3" y="15.3" width="2.4" height="4.8" rx="1.2" fill="#3DDC84"/><rect x="18.6" y="15.3" width="2.4" height="4.8" rx="1.2" fill="#3DDC84"/></svg></span>`;
	}
	if (/win/.test(low)) {
		return `<span class="inline-os-svg is-windows" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15"><rect x="2.5" y="2.5" width="8.8" height="8.8" rx="1" fill="#0078D4"/><rect x="12.7" y="2.5" width="8.8" height="8.8" rx="1" fill="#0078D4"/><rect x="2.5" y="12.7" width="8.8" height="8.8" rx="1" fill="#0078D4"/><rect x="12.7" y="12.7" width="8.8" height="8.8" rx="1" fill="#0078D4"/></svg></span>`;
	}
	if (/mac|darwin|ios|iphone|ipad|ipados/.test(low)) {
		return `<span class="inline-os-svg is-apple" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="#1F2328"><path d="M16.36 12.68c-.02-2.25 1.84-3.34 1.92-3.39-1.05-1.53-2.68-1.74-3.25-1.76-1.38-.14-2.7.82-3.4.82-.71 0-1.79-.8-2.95-.78-1.51.02-2.91.88-3.68 2.24-1.58 2.74-.4 6.79 1.13 9.01.75 1.09 1.65 2.31 2.83 2.26 1.14-.05 1.57-.73 2.94-.73 1.37 0 1.76.73 2.95.71 1.22-.02 1.99-1.1 2.73-2.19.86-1.26 1.22-2.49 1.24-2.55-.03-.01-2.37-.91-2.46-3.64zM14.13 6.08c.62-.75 1.04-1.79.92-2.83-.9.04-1.99.6-2.63 1.35-.57.66-1.07 1.72-.94 2.73 1 .08 2.02-.5 2.65-1.25z"/></svg></span>`;
	}
	if (/linux|ubuntu|debian|fedora|arch|chrome/.test(low)) {
		return `<span class="inline-os-svg is-linux" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><ellipse cx="12" cy="13.5" rx="6.5" ry="7.8" fill="#24292F"/><ellipse cx="12" cy="14.5" rx="4.2" ry="5.5" fill="#F8FAFC"/><circle cx="10.1" cy="8.2" r="1.2" fill="#FFFFFF"/><circle cx="13.9" cy="8.2" r="1.2" fill="#FFFFFF"/><circle cx="10.2" cy="8.3" r="0.55" fill="#111827"/><circle cx="13.8" cy="8.3" r="0.55" fill="#111827"/><polygon points="10.2,10.2 13.8,10.2 12,12.2" fill="#F59E0B"/><ellipse cx="8.4" cy="20.4" rx="2.4" ry="1.1" fill="#F59E0B"/><ellipse cx="15.6" cy="20.4" rx="2.4" ry="1.1" fill="#F59E0B"/></svg></span>`;
	}
	return `<span class="inline-os-svg" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/></svg></span>`;
}

/**
 * 渲染中转 / 代理节点彩色内联 SVG 标志（连接端非本机直连时使用）
 */
export function renderProxyNodeIconSvg() {
	return `<span class="inline-proxy-svg" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none"><rect x="3" y="3.5" width="18" height="6" rx="2" fill="#FFF7ED" stroke="#EA580C" stroke-width="1.8"/><rect x="3" y="14.5" width="18" height="6" rx="2" fill="#FEF2F2" stroke="#DC2626" stroke-width="1.8"/><circle cx="7" cy="6.5" r="1.2" fill="#EA580C"/><circle cx="7" cy="17.5" r="1.2" fill="#DC2626"/><path d="M12 9.5v5m0 0-2-2m2 2 2-2" stroke="#D97706" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}

const clientRgeoCache = new Map();

function cleanClientAdminName(name) {
	return String(name || "")
		.replace(/社区发展理事会$/u, "")
		.replace(/\s*Community Development Council$/i, "")
		.trim();
}

/**
 * 浏览器端直调免密钥 BigDataCloud 客户端逆地理编码接口，补全州/省、县/郡、市/区三级精准名称
 * （专门弥补服务端 Cloudflare Worker 共享出口偶发被反查接口限流的情况）
 */
export async function enrichGeoWithClientRgeo(geoObj, isEn = false) {
	const locLang = isEn ? "en" : "zh-Hans";
	if (!geoObj || geoObj._clientRgeoLang === locLang) return geoObj;
	const lat = Number(geoObj.lat ?? geoObj.latitude);
	const lon = Number(geoObj.lon ?? geoObj.longitude);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return geoObj;

	if (geoObj._rawCity === undefined) geoObj._rawCity = cleanClientAdminName(geoObj.city || "");
	if (geoObj._rawCountry === undefined) geoObj._rawCountry = String(geoObj.country || "").trim();
	const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)},${locLang}`;

	try {
		let parsed = clientRgeoCache.get(cacheKey);
		if (!parsed) {
			const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
			const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
			try {
				const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=${locLang}`;
				const res = await fetch(url, { signal: controller ? controller.signal : undefined });
				if (!res.ok) return geoObj;
				const data = await res.json();
				if (!data || !data.countryCode) return geoObj;

				const cc = String(data.countryCode || geoObj.countryCode || "").toUpperCase();
				const countryNm = String(data.countryName || "").trim();
				const admins = Array.isArray(data.localityInfo?.administrative)
					? [...data.localityInfo.administrative]
							.filter((a) => a && a.name && Number(a.adminLevel) > 2)
							.filter((a) => !(Number(a.adminLevel) === 3 && cc !== "HK" && cc !== "MO"))
							.sort((a, b) => Number(a.adminLevel) - Number(b.adminLevel))
					: [];

				const subs = [];
				const seenLevels = new Set();
				let state = "";
				let county = "";
				let city = "";
				let district = "";

				for (const item of admins) {
					const lvl = Number(item.adminLevel);
					if (seenLevels.has(lvl)) continue;
					const nm = cleanClientAdminName(item.name);
					if (!nm) continue;
					if (countryNm && (nm === countryNm || nm === "中华人民共和国" || nm === "中国大陆")) continue;
					if (cc === "SG" && /集水|water catchment/i.test(nm)) continue;
					seenLevels.add(lvl);
					if (!subs.some((x) => x.toLowerCase() === nm.toLowerCase())) subs.push(nm);
					if (lvl === 4 && !state) state = nm;
					if (lvl === 6 && !county) county = nm;
					if ((lvl === 5 || lvl === 7 || lvl >= 8) && nm) city = nm;
					if (lvl >= 6) district = nm;
				}
				if (!state && data.principalSubdivision) {
					const s = cleanClientAdminName(data.principalSubdivision);
					if (s && !subs.some((x) => x.toLowerCase() === s.toLowerCase())) {
						state = s;
						subs.unshift(s);
					}
				}
				if (!city && data.city) {
					const c = cleanClientAdminName(data.city);
					if (c && c !== countryNm) {
						city = c;
						if (!subs.some((x) => x.toLowerCase() === c.toLowerCase())) subs.push(c);
					}
				}
				if (subs.length) {
					parsed = { countryName: countryNm, state, county, city, district, subs };
					if (clientRgeoCache.size >= 200) {
						const oldest = clientRgeoCache.keys().next().value;
						if (oldest) clientRgeoCache.delete(oldest);
					}
					clientRgeoCache.set(cacheKey, parsed);
				}
			} finally {
				if (timer) clearTimeout(timer);
			}
		}

		if (parsed && parsed.subs.length) {
			const ctry = isEn ? parsed.countryName || geoObj._rawCountry || "" : geoObj._rawCountry || parsed.countryName || "";
			const cc = String(geoObj.countryCode || "").toUpperCase();
			// 若上游已携带 "译名 (English)"，仅提取其中的英文节点名，避免拼成 "达尔斯 (达尔斯 (The Dalles))"
			const parenAsciiMatch = String(geoObj._rawCity || "").match(/\(([A-Za-z][^)]+)\)\s*$/);
			const rawCity = parenAsciiMatch ? parenAsciiMatch[1].trim() : cleanClientAdminName(geoObj._rawCity || "");
			const subs = [...parsed.subs];
			const isCountryAscii =
				(cc === "SG" && /^singapore$/i.test(rawCity)) ||
				(cc === "HK" && /^hong kong$/i.test(rawCity)) ||
				(cc === "MO" && /^macao|macau$/i.test(rawCity));
			if (!isEn && rawCity && /[A-Za-z]/.test(rawCity) && !isCountryAscii && subs.length > 0) {
				if (!subs.some((x) => x.toLowerCase().includes(rawCity.toLowerCase()))) {
					subs[subs.length - 1] = `${subs[subs.length - 1]} (${rawCity})`;
				}
			}
			geoObj.region = parsed.state || subs[0] || "";
			geoObj.county = parsed.county || "";
			geoObj.city = subs[subs.length - 1] || parsed.city || "";
			geoObj.district = parsed.district || "";
			geoObj.subdivisions = subs;
			geoObj.location = [ctry, ...subs].filter(Boolean).join(" · ") || geoObj.location;
			geoObj._clientRgeoLang = locLang;
			geoObj._clientRgeoDone = true;
		}
	} catch {
		// 浏览器端增强失败时保持服务端原结果
	}
	return geoObj;
}

/**
 * 切换中英文界面时，轻量同步「你是谁」报告中的地名语言，避免重跑全部耗时探针
 */
export async function syncWhoamiReportGeoLang(report, appState, isEn = false) {
	if (!report || !appState) return report;
	const edge = appState.edgeProfile || {};
	const bestOverIp = appState.summary?.overseasV4 || (!edge.isLocalPreviewFallback && edge.ip ? edge.ip : "");
	const activeIntel = (bestOverIp && appState.homeIntelCache?.get(bestOverIp)) || null;
	const geoDetail =
		(Array.isArray(activeIntel?.subdivisions) && activeIntel.subdivisions.length ? activeIntel : null) ||
		(appState.whoamiGeoDetail?.ok && (!bestOverIp || appState.whoamiGeoDetail.ip === bestOverIp) ? appState.whoamiGeoDetail : null) ||
		activeIntel ||
		(appState.whoamiGeoDetail?.ok ? appState.whoamiGeoDetail : null);
	if (!geoDetail) return report;
	await enrichGeoWithClientRgeo(geoDetail, isEn);
	if (geoDetail.region) report.exitRegion = geoDetail.region;
	if (geoDetail.county !== undefined) report.exitCounty = geoDetail.county;
	if (geoDetail.city) report.exitCity = geoDetail.city;
	if (geoDetail.district !== undefined) report.exitDistrict = geoDetail.district;
	if (Array.isArray(geoDetail.subdivisions)) report.exitSubdivisions = [...geoDetail.subdivisions];
	if (geoDetail.location) report.exitLocationFull = geoDetail.location;
	return report;
}

/**
 * 双层 RTT 剪刀差探测：对比 CF 边缘节点握手延迟 (clientTcpRtt / clientQuicRtt) 与浏览器复用长连接的实际 HTTP RTT，
 * 用于在纯 CF Workers 下客观识别连接是否由中转/代理机器代开（不猜测具体代理机器 OS）。
 */
async function probeTcpHttpRttGap(edge = {}) {
	const fallbackEdgeRtt =
		typeof edge.edgeHandshakeRtt === "number"
			? edge.edgeHandshakeRtt
			: typeof edge.tcpRtt === "number"
				? edge.tcpRtt
				: typeof edge.quicRtt === "number"
					? edge.quicRtt
					: null;
	const fallbackProtocol = edge.httpProtocol || "-";
	const fallbackLocalDev = Boolean(edge.isLocalDev);

	try {
		const edgeSamples = [];
		const skewSamples = [];
		let isLocalDev = fallbackLocalDev;
		let httpProtocol = fallbackProtocol;

		const fetchPing = async (query) => {
			const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
			const timer = controller ? setTimeout(() => controller.abort(), 3800) : null;
			try {
				const reqStartEpoch = Date.now();
				const t0 = performance.now();
				const res = await fetch(`/api/ping?${query}&t=${Date.now()}`, {
					cache: "no-store",
					signal: controller ? controller.signal : undefined,
				});
				if (!res.ok) return { dt: null, data: null, skewMs: null };
				const data = await res.json();
				const dt = Math.max(0, Math.round(performance.now() - t0));
				const skewMs =
					typeof data?.serverTimeMs === "number"
						? Math.round(reqStartEpoch + dt / 2 - data.serverTimeMs)
						: null;
				return { dt, data, skewMs };
			} catch {
				// 单次探测超时或中断时直接返回空，不丢弃其他已收集样本
				return { dt: null, data: null, skewMs: null };
			} finally {
				if (timer) clearTimeout(timer);
			}
		};

		// 先发 1 次预热请求复用长连接并收集边缘握手元数据与实时时间差
		const warm = await fetchPing("w=1");
		if (warm.skewMs !== null) skewSamples.push(warm.skewMs);
		if (warm.data) {
			if (typeof warm.data.isLocalDev === "boolean") isLocalDev = warm.data.isLocalDev;
			if (warm.data.httpProtocol && warm.data.httpProtocol !== "-") httpProtocol = warm.data.httpProtocol;
			const wr =
				typeof warm.data.edgeHandshakeRtt === "number"
					? warm.data.edgeHandshakeRtt
					: typeof warm.data.tcpRtt === "number"
						? warm.data.tcpRtt
						: null;
			if (wr !== null) edgeSamples.push(wr);
		}

		// 串行至多 3 次测量复用连接 HTTP 往返耗时（高延迟跨洋链路取满 2 个样本后可提前收敛）
		const httpSamples = [];
		for (let i = 0; i < 3; i += 1) {
			const res = await fetchPing(`i=${i}`);
			if (res.dt !== null) httpSamples.push(res.dt);
			if (res.skewMs !== null) skewSamples.push(res.skewMs);
			if (res.data) {
				if (typeof res.data.isLocalDev === "boolean") isLocalDev = res.data.isLocalDev;
				if (res.data.httpProtocol && res.data.httpProtocol !== "-") httpProtocol = res.data.httpProtocol;
				const sr =
					typeof res.data.edgeHandshakeRtt === "number"
						? res.data.edgeHandshakeRtt
						: typeof res.data.tcpRtt === "number"
							? res.data.tcpRtt
							: null;
				if (sr !== null) edgeSamples.push(sr);
			}
			if (i >= 1 && httpSamples.length >= 2 && res.dt !== null && res.dt > 550) break;
		}
		if (httpSamples.length === 0 && warm.dt !== null) {
			httpSamples.push(warm.dt);
		}

		const edgeRtt = edgeSamples.length > 0 ? Math.min(...edgeSamples) : fallbackEdgeRtt;
		const sortedHttp = [...httpSamples].sort((a, b) => a - b);
		const httpRtt = sortedHttp.length >= 2 ? sortedHttp[1] : (sortedHttp[0] ?? null);
		const sortedSkew = [...skewSamples].sort((a, b) => a - b);
		const serverSkewMs = sortedSkew.length > 0 ? sortedSkew[Math.floor(sortedSkew.length / 2)] : null;
		const gapMs = edgeRtt !== null && httpRtt !== null ? Math.max(0, Math.round(httpRtt - edgeRtt)) : null;
		const ratio =
			edgeRtt !== null && httpRtt !== null
				? edgeRtt > 0
					? Number((httpRtt / edgeRtt).toFixed(1))
					: httpRtt >= 25
						? 99
						: 1
				: null;

		let status = "unavailable";
		if (!isLocalDev && edgeRtt !== null && httpRtt !== null && gapMs !== null) {
			if ((gapMs >= 30 && httpRtt >= edgeRtt * 2.2) || (edgeRtt <= 10 && httpRtt >= 38 && gapMs >= 28)) {
				status = "proxy_suspected";
			} else {
				status = "direct_likely";
			}
		}

		return {
			status,
			edgeRtt,
			httpRtt,
			gapMs,
			ratio,
			serverSkewMs,
			httpProtocol,
			isLocalDev,
		};
	} catch {
		return {
			status: "unavailable",
			edgeRtt: null,
			httpRtt: null,
			gapMs: null,
			ratio: null,
			serverSkewMs: null,
			httpProtocol: fallbackProtocol,
			isLocalDev: fallbackLocalDev,
		};
	}
}

async function sha256Short(text) {
	const str = String(text || "");
	try {
		if (window.crypto?.subtle) {
			const buf = new TextEncoder().encode(str);
			const digest = await window.crypto.subtle.digest("SHA-256", buf);
			return Array.from(new Uint8Array(digest))
				.map((b) => b.toString(16).padStart(2, "0"))
				.join("")
				.slice(0, 16);
		}
	} catch {
		// 降级为 32 位混合哈希
	}
	let h1 = 0x811c9dc5;
	let h2 = 0x9e3779b9;
	for (let i = 0; i < str.length; i += 1) {
		const ch = str.charCodeAt(i);
		h1 ^= ch;
		h1 = Math.imul(h1, 0x01000193);
		h2 ^= ch + i;
		h2 = Math.imul(h2, 0x85ebca6b);
	}
	return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function drawCanvasSample() {
	const canvas = document.createElement("canvas");
	canvas.width = 240;
	canvas.height = 64;
	const ctx = canvas.getContext("2d");
	if (!ctx) return "";
	ctx.textBaseline = "top";
	ctx.fillStyle = "#f4f4f5";
	ctx.fillRect(0, 0, 240, 64);
	ctx.fillStyle = "#c96442";
	ctx.fillRect(108, 6, 72, 24);
	ctx.font = "14px 'Arial', 'PingFang SC', sans-serif";
	ctx.fillStyle = "#1f4e78";
	ctx.fillText("Dingdang-IPTest 🔒 2026", 8, 12);
	ctx.font = "16px 'Georgia', serif";
	ctx.fillStyle = "rgba(85, 107, 47, 0.88)";
	ctx.fillText("Cwm fjordbank glyphs 😀", 8, 36);
	ctx.strokeStyle = "#3b74a8";
	ctx.beginPath();
	ctx.arc(210, 32, 18, 0, Math.PI * 1.4);
	ctx.stroke();
	return canvas.toDataURL();
}

async function probeCanvas() {
	try {
		const d1 = drawCanvasSample();
		const d2 = drawCanvasSample();
		if (!d1) return { supported: false, hash: "-", noisy: false };
		const hash1 = await sha256Short(d1);
		const hash2 = await sha256Short(d2);
		return { supported: true, hash: hash1, noisy: hash1 !== hash2 };
	} catch {
		return { supported: false, hash: "-", noisy: false };
	}
}

async function probeWebgl() {
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
		if (!gl) return { supported: false, vendor: "-", renderer: "-", hash: "-", extCount: 0, isVm: false };

		const ext = gl.getExtension("WEBGL_debug_renderer_info");
		const vendor = ext ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "-") : String(gl.getParameter(gl.VENDOR) || "-");
		const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "-") : String(gl.getParameter(gl.RENDERER) || "-");
		const exts = gl.getSupportedExtensions() || [];
		const version = String(gl.getParameter(gl.VERSION) || "-");
		const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
		const hash = await sha256Short(`${vendor}|${renderer}|${version}|${maxTex}|${exts.join(",")}`);
		const isVm = /swiftshader|llvmpipe|software|vmware|virtualbox|qemu/i.test(`${vendor} ${renderer}`);
		return {
			supported: true,
			isWebgl2: typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext,
			vendor,
			renderer,
			extCount: exts.length,
			maxTextureSize: maxTex,
			hash,
			isVm,
		};
	} catch {
		return { supported: false, vendor: "-", renderer: "-", hash: "-", extCount: 0, isVm: false };
	}
}

async function probeAudio() {
	const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
	if (!Ctx) return { supported: false, hash: "-", sum: 0 };
	try {
		const ctx = new Ctx(1, 8192, 44100);
		const osc = ctx.createOscillator();
		const comp = ctx.createDynamicsCompressor();
		osc.type = "triangle";
		osc.frequency.setValueAtTime(1000, 0);
		comp.threshold.setValueAtTime(-50, 0);
		comp.knee.setValueAtTime(40, 0);
		comp.ratio.setValueAtTime(12, 0);
		comp.attack.setValueAtTime(0, 0);
		comp.release.setValueAtTime(0.25, 0);
		osc.connect(comp);
		comp.connect(ctx.destination);
		osc.start(0);
		const rendered = await Promise.race([
			ctx.startRendering(),
			new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1200)),
		]);
		const data = rendered.getChannelData(0);
		let sum = 0;
		const sampleParts = [];
		for (let i = 1000; i < 1500; i += 1) {
			sum += Math.abs(data[i] || 0);
			if (i % 10 === 0) sampleParts.push((data[i] || 0).toFixed(7));
		}
		const hash = await sha256Short(sampleParts.join(","));
		return { supported: true, hash, sum: Number(sum.toFixed(6)) };
	} catch {
		return { supported: false, hash: "-", sum: 0 };
	}
}

async function probeFonts() {
	try {
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		if (!ctx) return { count: 0, list: [], hash: "-" };
		const testStr = "mmmmmmmmlliWWWWWW中文测试";
		const bases = ["monospace", "sans-serif", "serif"];
		const baseWidths = bases.map((b) => {
			ctx.font = `48px ${b}`;
			return ctx.measureText(testStr).width;
		});
		const detected = [];
		for (const font of COMMON_TEST_FONTS) {
			const matched = bases.some((b, idx) => {
				ctx.font = `48px '${font}', ${b}`;
				return Math.abs(ctx.measureText(testStr).width - baseWidths[idx]) > 0.1;
			});
			if (matched) detected.push(font);
		}
		const hash = await sha256Short(detected.join("|"));
		return { count: detected.length, list: detected, hash };
	} catch {
		return { count: 0, list: [], hash: "-" };
	}
}

async function probeRefreshRate() {
	if (typeof window.requestAnimationFrame !== "function") return null;
	return new Promise((resolve) => {
		const times = [];
		const step = (ts) => {
			times.push(ts);
			if (times.length >= 12) {
				const diffs = [];
				for (let i = 1; i < times.length; i += 1) {
					const d = times[i] - times[i - 1];
					if (d > 2 && d < 100) diffs.push(d);
				}
				if (!diffs.length) {
					resolve(60);
					return;
				}
				diffs.sort((a, b) => a - b);
				const med = diffs[Math.floor(diffs.length / 2)];
				const rawHz = 1000 / med;
				const snapped = [60, 75, 90, 120, 144, 165, 240].reduce((best, cand) =>
					Math.abs(cand - rawHz) < Math.abs(best - rawHz) ? cand : best,
				);
				resolve(Math.abs(snapped - rawHz) < 8 ? snapped : Math.round(rawHz));
				return;
			}
			window.requestAnimationFrame(step);
		};
		window.requestAnimationFrame(step);
		setTimeout(() => resolve(60), 700);
	});
}

function detectApiTampering() {
	const suspects = [];
	const checks = [
		["Canvas.toDataURL", HTMLCanvasElement?.prototype?.toDataURL],
		["WebGL.getParameter", WebGLRenderingContext?.prototype?.getParameter],
		["Date.getTimezoneOffset", Date?.prototype?.getTimezoneOffset],
		["Intl.resolvedOptions", Intl?.DateTimeFormat?.prototype?.resolvedOptions],
	];
	for (const [label, fn] of checks) {
		try {
			if (typeof fn === "function") {
				const s = Function.prototype.toString.call(fn);
				if (!s.includes("[native code]")) suspects.push(label);
			}
		} catch {
			suspects.push(label);
		}
	}
	return suspects;
}

function detectAdBlock() {
	try {
		const bait = document.createElement("div");
		bait.className = "adsbox ad-banner pub_300x250";
		bait.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:10px;height:10px;";
		document.body.appendChild(bait);
		const cs = window.getComputedStyle(bait);
		const blocked = cs.display === "none" || cs.visibility === "hidden" || bait.offsetHeight === 0;
		bait.remove();
		return blocked;
	} catch {
		return false;
	}
}

function parseUaInfo(ua, uaData) {
	let browser = "Unknown";
	if (uaData?.brands?.length) {
		const isGrease = (brand) => /Not[^a-z0-9]*A[^a-z0-9]*Brand/i.test(String(brand || ""));
		const valid =
			uaData.brands.find((b) => !isGrease(b.brand) && !/Chromium/i.test(b.brand)) ||
			uaData.brands.find((b) => !isGrease(b.brand));
		if (valid) browser = `${valid.brand} ${valid.version}`;
	}
	if (browser === "Unknown") {
		const m =
			ua.match(/(Edg|Chrome|Firefox|Safari|OPR)\/([\d.]+)/i) ||
			ua.match(/Version\/([\d.]+).*Safari/i);
		if (m) browser = m[2] ? `${m[1]} ${m[2].split(".")[0]}` : `Safari ${m[1]}`;
	}
	let os = uaData?.platform || "";
	if (!os) {
		if (/Windows NT/i.test(ua)) os = "Windows";
		else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
		else if (/Android/i.test(ua)) os = "Android";
		else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
		else if (/Linux/i.test(ua)) os = "Linux";
		else os = navigator.platform || "Unknown";
	}
	return { os, browser };
}

/**
 * 精确归一化语言标签：严格区分简中 (zh-hans)、繁中 (zh-hant) 与裸通用中文 (zh)，其余返回小写主语种代码
 */
function normalizeLangCheckKey(rawTag) {
	const { base, script, region } = parseLangLocaleTag(rawTag);
	if (!base) return "";
	if (base === "zh") {
		if (script === "Hant" || region === "TW" || region === "HK" || region === "MO") {
			return "zh-hant";
		}
		if (script === "Hans" || region === "CN" || region === "SG" || region === "MY") {
			return "zh-hans";
		}
		return "zh";
	}
	return base;
}

/**
 * 三档多语种兼容度评估：
 * match（当地官方/主流语言，0 扣分）/ secondary（同语系变体或通用英语等常见次选，轻度扣分）/ mismatch（跨语系硬冲突，高扣分）
 */
export function evaluateLanguageCompatibility(langsInput, cc) {
	const code = String(cc || "").trim().toUpperCase();
	const profile = COUNTRY_LANG_PROFILES[code];
	const list = (Array.isArray(langsInput) ? langsInput : [langsInput])
		.map((x) => String(x || "").trim())
		.filter(Boolean);
	const rawFirst = list[0] || "";
	const firstKey = normalizeLangCheckKey(rawFirst);

	if (!code || !profile || !firstKey) {
		return {
			known: false,
			status: "unknown",
			ok: true,
			penalty: 0,
			severity: "low",
			labelHint: profile?.labelHint || "",
			detailZh: rawFirst ? `语言 ${rawFirst}` : "-",
			detailEn: rawFirst || "-",
		};
	}

	const hasLocalNonEnInRest = list.slice(1, 5).some((tag) => {
		const k = normalizeLangCheckKey(tag);
		return k && k !== "en" && profile.primary.includes(k);
	});

	if (profile.primary.includes(firstKey)) {
		return {
			known: true,
			status: "match",
			ok: true,
			penalty: 0,
			severity: "low",
			labelHint: profile.labelHint,
			detailZh: `语言 ${rawFirst} 符合 ${code} 主流习惯`,
			detailEn: `${rawFirst} matches ${code}`,
		};
	}

	if (profile.secondary.includes(firstKey)) {
		let penalty = 4;
		let detailZh = `首选语言 ${rawFirst} 为 ${code} 常见次选语种（主流为 ${profile.labelHint}）`;
		let detailEn = `Primary ${rawFirst} is common secondary in ${code} (typical ${profile.labelHint})`;
		if (firstKey === "zh") {
			penalty = 3;
			detailZh = `首选语言 ${rawFirst} 为通用中文标签（${code} 常用 ${profile.labelHint}，属合理常见配置）`;
			detailEn = `Primary ${rawFirst} is generic Chinese (${code} typically uses ${profile.labelHint}; minor difference)`;
		} else if (firstKey === "zh-hans" || firstKey === "zh-hant") {
			penalty = 4;
			detailZh = `首选语言 ${rawFirst} 同属中文语系，仅简繁习惯与 ${code}（${profile.labelHint}）不同`;
			detailEn = `Primary ${rawFirst} is Chinese script variant of ${code} (${profile.labelHint})`;
		} else if (firstKey === "en") {
			penalty = hasLocalNonEnInRest ? 3 : 4;
			detailZh = `首选语言 ${rawFirst} 为国际通用英语${hasLocalNonEnInRest ? "（次选语言已含当地语种）" : `（${code} 本土首选 ${profile.labelHint}）`}`;
			detailEn = `Primary ${rawFirst} is global English${hasLocalNonEnInRest ? " (local language in secondary list)" : ` (${code} prefers ${profile.labelHint})`}`;
		}
		return {
			known: true,
			status: "secondary",
			ok: false,
			penalty,
			severity: "low",
			labelHint: profile.labelHint,
			detailZh,
			detailEn,
		};
	}

	if (hasLocalNonEnInRest) {
		return {
			known: true,
			status: "secondary",
			ok: false,
			penalty: 6,
			severity: "med",
			labelHint: profile.labelHint,
			detailZh: `首选语言 ${rawFirst} 非本土主流，但语言列表含当地语种（${profile.labelHint}）`,
			detailEn: `Primary ${rawFirst} differs, though local language (${profile.labelHint}) is in secondary list`,
		};
	}

	return {
		known: true,
		status: "mismatch",
		ok: false,
		penalty: 12,
		severity: "high",
		labelHint: profile.labelHint,
		detailZh: `首选语言 ${rawFirst} 与出口国 ${code}（常用 ${profile.labelHint}）跨语系不符`,
		detailEn: `Primary ${rawFirst} mismatches ${code} (${profile.labelHint})`,
	};
}

/**
 * 规范化比对 UA、navigator.platform 与 Sec-CH-UA-Platform，避免 macOS / iOS / Android 命名格式差异导致误报
 */
export function checkUaPlatformMismatch(ua = "", navPlatform = "", chPlatform = "") {
	const uaStr = String(ua || "");
	const navStr = String(navPlatform || "");
	const chStr = String(chPlatform || "").replace(/["']/g, "").trim().toLowerCase();

	let uaOs = "";
	if (/Windows/i.test(uaStr)) uaOs = "windows";
	else if (/Android/i.test(uaStr)) uaOs = "android";
	else if (/iPhone|iPad|iPod/i.test(uaStr)) uaOs = "ios";
	else if (/Macintosh|Mac OS X/i.test(uaStr)) uaOs = "macos";
	else if (/CrOS/i.test(uaStr)) uaOs = "chromeos";
	else if (/Linux/i.test(uaStr)) uaOs = "linux";

	let chOs = "";
	if (chStr.includes("windows")) chOs = "windows";
	else if (chStr === "macos" || chStr.includes("mac os")) chOs = "macos";
	else if (chStr === "ios") chOs = "ios";
	else if (chStr.includes("android")) chOs = "android";
	else if (chStr.includes("chrome") || chStr.includes("cros")) chOs = "chromeos";
	else if (chStr.includes("linux")) chOs = "linux";

	let navOs = "";
	if (/^Win/i.test(navStr)) navOs = "windows";
	else if (/^Mac/i.test(navStr)) navOs = "macos";
	else if (/iPhone|iPad|iPod/i.test(navStr)) navOs = "ios";
	else if (/Android|Linux/i.test(navStr)) navOs = "linux_like";

	if (uaOs && chOs && uaOs !== chOs) return true;
	if (uaOs && navOs) {
		if (navOs === "linux_like") {
			return !(uaOs === "android" || uaOs === "linux" || uaOs === "chromeos");
		}
		return navOs !== uaOs;
	}
	return false;
}

/**
 * 按协议族与归属国计算逻辑出口组数，避免同一地区的原生双栈 (1 IPv4 + 1 IPv6) 被误判为跨站分流
 */
export function computeEffectiveSplitExits(splitResults, splitGeoMap = {}, summary = {}) {
	const values =
		splitResults instanceof Map
			? Array.from(splitResults.values())
			: Array.isArray(splitResults)
				? splitResults
				: [];
	const ips = Array.from(new Set(values.filter((r) => r?.ok && r.ip).map((r) => String(r.ip).trim()).filter(Boolean)));
	if (ips.length === 0) return 0;
	if (ips.length === 1) return 1;

	const getIpCountry = (ip) => {
		const geoCc = splitGeoMap?.[ip]?.countryCode;
		if (geoCc) return String(geoCc).trim().toUpperCase();
		if (summary?.domesticIp && ip === summary.domesticIp) return String(summary.domesticCode || "").trim().toUpperCase();
		if (summary?.overseasV4 && ip === summary.overseasV4) return String(summary.overseasV4Code || "").trim().toUpperCase();
		if (summary?.overseasV6 && ip === summary.overseasV6) return String(summary.overseasV6Code || "").trim().toUpperCase();
		if (summary?.domesticV6 && ip === summary.domesticV6) return String(summary.domesticV6Code || "").trim().toUpperCase();
		return "";
	};

	const v4Ips = ips.filter((ip) => ip.includes("."));
	const v6Ips = ips.filter((ip) => ip.includes(":"));

	if (v4Ips.length <= 1 && v6Ips.length <= 1) {
		const c4 = v4Ips[0] ? getIpCountry(v4Ips[0]) : "";
		const c6 = v6Ips[0] ? getIpCountry(v6Ips[0]) : "";
		if (!c4 || !c6 || c4 === c6) return 1;
		return 2;
	}

	const v4Countries = new Set(v4Ips.map(getIpCountry).filter(Boolean));
	const v6Countries = new Set(v6Ips.map(getIpCountry).filter(Boolean));
	const crossProtoDiff =
		v4Ips.length > 0 &&
		v6Ips.length > 0 &&
		v4Countries.size > 0 &&
		v6Countries.size > 0 &&
		![...v6Countries].some((c) => v4Countries.has(c))
			? 1
			: 0;
	return Math.max(v4Ips.length, v6Ips.length) + crossProtoDiff;
}

/**
 * 执行完整零授权指纹采集与隐私伪装分析
 */
export async function collectWhoamiReport(appState) {
	const ua = navigator.userAgent || "";
	let highEntropy = {};
	try {
		if (navigator.userAgentData?.getHighEntropyValues) {
			highEntropy = await Promise.race([
				navigator.userAgentData.getHighEntropyValues(["architecture", "bitness", "model", "platformVersion"]),
				new Promise((r) => setTimeout(() => r({}), 400)),
			]);
		}
	} catch {
		highEntropy = {};
	}

	const [canvas, webgl, audio, fonts, refreshHz] = await Promise.all([
		probeCanvas(),
		probeWebgl(),
		probeAudio(),
		probeFonts(),
		probeRefreshRate(),
	]);

	// 硬件与系统接口
	const uaMeta = parseUaInfo(ua, navigator.userAgentData);
	const intlOpts = Intl.DateTimeFormat().resolvedOptions();
	const tz = intlOpts.timeZone || "-";
	const hourCycle = intlOpts.hourCycle || (new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle || "-");
	const languages = Array.isArray(navigator.languages) ? [...navigator.languages] : [navigator.language || ""];
	const cores = navigator.hardwareConcurrency || "-";
	const memory = navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "-";

	// 数学精度指纹 + DOMRect 几何指纹
	const mathHash = await sha256Short([Math.sin(1.23456), Math.cos(0.98765), Math.tan(1.111), Math.acos(0.5), Math.expm1(1)].join("|"));
	let domRectHash = "-";
	try {
		const el = document.createElement("span");
		el.textContent = "dingdang-ip-test-rect";
		el.style.cssText = "position:absolute;left:-9999px;font-size:16.7px;font-family:sans-serif;";
		document.body.appendChild(el);
		const r = el.getBoundingClientRect();
		el.remove();
		domRectHash = await sha256Short(`${r.width.toFixed(4)}x${r.height.toFixed(4)}`);
	} catch {
		domRectHash = "-";
	}

	let devicesSummary = "-";
	try {
		if (navigator.mediaDevices?.enumerateDevices) {
			const devs = await navigator.mediaDevices.enumerateDevices();
			const cams = devs.filter((d) => d.kind === "videoinput").length;
			const mics = devs.filter((d) => d.kind === "audioinput").length;
			const spks = devs.filter((d) => d.kind === "audiooutput").length;
			devicesSummary = `Cam ${cams} · Mic ${mics} · AudioOut ${spks}`;
		}
	} catch {
		devicesSummary = "-";
	}

	let storageQuota = "-";
	try {
		if (navigator.storage?.estimate) {
			const est = await navigator.storage.estimate();
			if (est?.quota) storageQuota = `${(est.quota / (1024 * 1024 * 1024)).toFixed(1)} GB`;
		}
	} catch {
		storageQuota = "-";
	}

	let batteryText = "-";
	try {
		if (navigator.getBattery) {
			const bat = await navigator.getBattery();
			batteryText = `${Math.round((bat.level || 0) * 100)}% (${bat.charging ? "充电中" : "电池"})`;
		}
	} catch {
		batteryText = "受限/不支持";
	}

	let voicesCount = 0;
	try {
		voicesCount = window.speechSynthesis?.getVoices?.().length || 0;
	} catch {
		voicesCount = 0;
	}

	// 隐私信号与篡改检测
	const apiSuspects = detectApiTampering();
	const adBlock = detectAdBlock();
	const webdriver = Boolean(navigator.webdriver);
	const cookieEnabled = Boolean(navigator.cookieEnabled);
	const dnt = navigator.doNotTrack || window.doNotTrack || "未开启";
	const gpc = navigator.globalPrivacyControl ? "开启 (1)" : "未开启";
	const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches || false;
	const p3Color = window.matchMedia?.("(color-gamut: p3)")?.matches ? "Display-P3" : "sRGB";
	const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
	const netConnText = conn ? `${conn.effectiveType || "-"} / RTT ${conn.rtt ?? "-"}ms / ${conn.downlink ?? "-"}Mbps` : "-";

	// 跨模块网络联动数据
	const edge = appState.edgeProfile || {};
	const hdrs = edge.requestHeaders || {};
	const connProbe = await probeTcpHttpRttGap(edge);
	const bestOverIp = appState.summary?.overseasV4 || (!edge.isLocalPreviewFallback && edge.ip ? edge.ip : "");
	const activeIntel = (bestOverIp && appState.homeIntelCache?.get(bestOverIp)) || null;
	const geoDetail =
		(Array.isArray(activeIntel?.subdivisions) && activeIntel.subdivisions.length ? activeIntel : null) ||
		(appState.whoamiGeoDetail?.ok && (!bestOverIp || appState.whoamiGeoDetail.ip === bestOverIp) ? appState.whoamiGeoDetail : null) ||
		activeIntel ||
		(appState.whoamiGeoDetail?.ok ? appState.whoamiGeoDetail : null);
	const isUiEn = typeof document !== "undefined" && String(document.documentElement?.lang || "").toLowerCase().startsWith("en");
	if (geoDetail) {
		await enrichGeoWithClientRgeo(geoDetail, isUiEn);
	}
	const exitCountry = geoDetail?.countryCode || appState.summary?.overseasV4Code || edge.country || "";
	const exitRegion = geoDetail?.region || (edge.region || "");
	const exitCounty = geoDetail?.county || "";
	const exitCity = geoDetail?.city || (edge.city || "");
	const exitDistrict = geoDetail?.district || "";
	const exitSubdivisions = Array.isArray(geoDetail?.subdivisions) ? geoDetail.subdivisions : [];
	const exitLocationFull = geoDetail?.location || edge.location || "";
	const exitAsn = geoDetail?.asn || edge.asn || "-";

	const serverSkewMs = typeof connProbe.serverSkewMs === "number" ? connProbe.serverSkewMs : null;
	const gpuShort = cleanGpuName(webgl.renderer);
	const deviceTier = classifyDeviceTier(gpuShort, cores, refreshHz, webgl.isVm);
	const crossHwHash = await sha256Short(`${screen.width}x${screen.height}|${cores}|${webgl.renderer}|${fonts.hash}`);
	const fingerprintId = await sha256Short(`${crossHwHash}|${canvas.hash}|${audio.hash}|${tz}|${languages.join(",")}`);

	// DNS 与 WebRTC 状态检查（与 #/leak 判定口径严格统一；若当前出口本身即 CN 直连，不将国内 DNS 误报为泄露）
	const dnsItems = Array.isArray(appState.dnsItems) ? appState.dnsItems : [];
	const overDnsItems = dnsItems.filter((i) => !i.isDomestic);
	const exitUpper = String(exitCountry || "").toUpperCase();
	const dnsPending = Boolean(!appState.dnsDone && (appState.dnsPromise || (appState.dnsDone === false && dnsItems.length === 0)));
	const dnsFailed = Boolean(appState.dnsDone && dnsItems.length === 0);
	const dnsDomesticOnly = Boolean(appState.dnsDone && exitUpper !== "CN" && dnsItems.length > 0 && overDnsItems.length === 0);
	const leakedDnsItem =
		exitUpper !== "CN"
			? overDnsItems.find((i) => isMainlandChinaResolver(i, appState.summary?.domesticIp || "")) || null
			: null;
	const dnsLeakFlag = Boolean(leakedDnsItem);
	const firstOverDns = overDnsItems[0] || null;
	const dnsIspClean =
		firstOverDns?.isp && firstOverDns.isp !== "未知" && firstOverDns.isp !== "Unknown" ? ` · ${firstOverDns.isp}` : "";
	const dnsDetailZh = dnsLeakFlag
		? `海外 DNS 混入国内解析：${leakedDnsItem.ip}${leakedDnsItem.isp ? ` (${leakedDnsItem.isp})` : ""}`
		: dnsPending && overDnsItems.length === 0
			? "正在并发探测 4 路递归 DNS 出口..."
			: dnsFailed
				? "海外 DNS 探针暂未返回，可点「重新扫描」或直达详查"
				: dnsDomesticOnly
					? `仅检出国内 DNS (${dnsItems[0]?.ip || "-"})，海外探针未返回`
					: overDnsItems.length > 0
						? `已测 ${overDnsItems.length} 路海外 DNS · 未见回落国内（如 ${firstOverDns.ip}${dnsIspClean}）`
						: "正在准备递归 DNS 探测...";
	const dnsDetailEn = dnsLeakFlag
		? `Global DNS leaked to domestic ISP: ${leakedDnsItem.ip}${leakedDnsItem.isp ? ` (${leakedDnsItem.isp})` : ""}`
		: dnsPending && overDnsItems.length === 0
			? "Probing 4 recursive DNS resolvers..."
			: dnsFailed
				? "Global DNS probes timed out; click Rescan or Audit"
				: dnsDomesticOnly
					? `Domestic DNS only (${dnsItems[0]?.ip || "-"}); global probes timed out`
					: overDnsItems.length > 0
						? `${overDnsItems.length} global DNS probe(s) clean (e.g. ${firstOverDns.ip}${dnsIspClean})`
						: "Preparing recursive DNS check...";

	const rtc = appState.webrtc || null;
	const rtcEntries = rtc ? rtc.entries || rtc.candidates || [] : [];
	const rtcLocalCount = rtcEntries.filter((e) => e.kind === "local" || e.kind === "private").length;
	const rtcTunExposed = rtcEntries.some((e) => /^198\.(18|19)\./.test(e.address || ""));
	const rtcHasMdns = rtcEntries.some((e) => e?.kind === "mdns");
	const rtcStunCount = rtc?.stunCount || 4;
	const rtcPublicEntries = rtcEntries.filter((e) => e.kind === "public");
	const rtcPub = rtcPublicEntries[0]?.address || "";
	const knownOverIps = new Set([bestOverIp, appState.summary?.overseasV6, edge.ip].filter(Boolean));
	const leakedPublicEntry = rtcPublicEntries.find(
		(e) =>
			(appState.summary?.domesticIp && e.address === appState.summary.domesticIp) ||
			(appState.summary?.domesticV6 && e.address === appState.summary.domesticV6) ||
			(knownOverIps.size > 0 && !knownOverIps.has(e.address)),
	);
	const rtcLeakedCn = Boolean(leakedPublicEntry);
	const rtcLeakedCountry = leakedPublicEntry
		? (appState.summary?.domesticIp && leakedPublicEntry.address === appState.summary.domesticIp) ||
			(appState.summary?.domesticV6 && leakedPublicEntry.address === appState.summary.domesticV6)
			? appState.summary?.domesticCode || "CN"
			: appState.splitGeoMap?.[leakedPublicEntry.address]?.countryCode || ""
		: "";
	const rtcPending = !rtc;
	const rtcLeak = Boolean(!rtcPending && (rtcLocalCount > 0 || rtcLeakedCn));
	const rtcCleanDetailZh =
		rtcPublicEntries.length > 0
			? `已测 ${rtcStunCount} 路 STUN · 反射公网 IP 匹配出口 (${rtcPub})`
			: rtcHasMdns
				? `已测 ${rtcStunCount} 路 STUN · mDNS 匿名保护生效`
				: rtc?.supported === false
					? "浏览器已禁用 WebRTC"
					: `已测 ${rtcStunCount} 路 STUN · 无活跃泄露候选`;
	const rtcCleanDetailEn =
		rtcPublicEntries.length > 0
			? `${rtcStunCount} STUN probes · public IP matches exit (${rtcPub})`
			: rtcHasMdns
				? `${rtcStunCount} STUN probes · mDNS privacy protection active`
				: rtc?.supported === false
					? "WebRTC disabled in browser"
					: `${rtcStunCount} STUN probes · no leak candidates exposed`;

	// 17 项真人可信度与抗追踪核心检查清单（分档扣分 + 消除维度串扰）
	const tzRel = classifyTzRelation(tz, exitCountry);
	const tzOk = tzRel === "exact" || tzRel === "unknown";
	const langEval = evaluateLanguageCompatibility(languages, exitCountry);
	const sysLocale = intlOpts.locale || "";
	const sysEval = evaluateLanguageCompatibility(sysLocale ? [sysLocale] : languages, exitCountry);
	let sysPenalty = 0;
	let sysSeverity = "low";
	let sysFailTitleZh = "系统区域格式 (Intl) 暴露真实地";
	let sysFailTitleEn = "System Intl locale mismatches exit";
	if (!sysEval.ok) {
		if (sysEval.status === "secondary") {
			sysPenalty = !langEval.ok ? 2 : 3;
			sysSeverity = "low";
			sysFailTitleZh = "系统区域格式与当地默认略有差异";
			sysFailTitleEn = "System locale shows minor regional difference";
		} else if (langEval.ok) {
			sysPenalty = 8;
			sysSeverity = "med";
		} else {
			sysPenalty = 4;
			sysSeverity = "low";
			sysFailTitleZh = "系统区域格式与出口国不一致";
			sysFailTitleEn = "System locale mismatches exit country";
		}
	}
	const rttMs = connProbe.httpRtt ?? (typeof edge.rtt === "number" ? edge.rtt : null);
	const clockSkewFlag = Boolean(serverSkewMs !== null && Math.abs(serverSkewMs) > 5000);
	const fpBrowserFlag = Boolean(
		webgl.isVm ||
			(!webgl.supported && Number(cores) <= 2) ||
			(typeof screen !== "undefined" && (screen.width === 0 || screen.height === 0)),
	);
	const uaVsPlatformMismatch = checkUaPlatformMismatch(ua, navigator.platform || "", hdrs.secChUaPlatform || "");
	const proxyHeaderPresent = Boolean(hdrs.via || hdrs.forwarded);
	const exitIpType = activeIntel?.ipType || geoDetail?.ipType || appState.summary?.overseasIpType || "";
	const isDcExit = Boolean(exitIpType === "hosting");
	const exitRegisteredCountry = String(activeIntel?.origin?.registeredCountry || "").toUpperCase();
	const exitIsBroadcast = Boolean(activeIntel?.origin?.isBroadcast);
	const exitAnycast = Boolean(activeIntel?.origin?.anycast);
	const dcFailMildBroadcast = Boolean(!isDcExit && exitIsBroadcast);
	const uniqueSplitIps = computeEffectiveSplitExits(appState.splitResults, appState.splitGeoMap, appState.summary);
	const hasPrivacySandbox = typeof document.browsingTopics === "function" || typeof window.sharedStorage !== "undefined";

	const checks = [
		{
			id: "tz_ip",
			nameZh: "时区与 IP 归属一致",
			nameEn: "Timezone vs IP",
			failTitleZh: tzRel === "same_offset" ? "同为 UTC 偏移但时区城市不同" : "系统时区与 IP 归属打架",
			failTitleEn: tzRel === "same_offset" ? "Same UTC offset, different city than exit" : "Timezone mismatches IP region",
			ok: tzOk,
			inDisguise: true,
			inPrivacy: false,
			severity: tzRel === "same_offset" ? "low" : "high",
			disguisePenalty: tzRel === "same_offset" ? 5 : 16,
			privacyPenalty: 0,
			detailZh:
				tzRel === "same_offset"
					? `系统时区 ${tz} 与出口 ${exitCountry} 同属同一 UTC 偏移，仅代表城市不同`
					: tzRel === "cross"
						? `系统时区为 ${tz}，但出口 IP 在 ${exitCountry}`
						: `${tz} (${exitCountry || "-"})`,
			detailEn:
				tzRel === "same_offset"
					? `TZ ${tz} shares UTC offset with ${exitCountry}; only city differs`
					: tzRel === "cross"
						? `TZ ${tz} mismatches IP ${exitCountry}`
						: `${tz} (${exitCountry || "-"})`,
			fixZh: "切换浏览器独立配置文件或将系统/插件时区改为目标地区",
			fixEn: "Align browser/system timezone with exit region",
		},
		{
			id: "lang_ip",
			nameZh: "浏览器语言与 IP 一致",
			nameEn: "Language vs IP",
			failTitleZh: langEval.status === "secondary" ? "浏览器语言与当地主流略有差异" : "首选语言与 IP 所在国不符",
			failTitleEn: langEval.status === "secondary" ? "Browser language is an acceptable variant" : "Browser language mismatches IP country",
			ok: langEval.ok,
			inDisguise: true,
			inPrivacy: false,
			severity: langEval.severity,
			disguisePenalty: langEval.ok ? 0 : langEval.penalty,
			privacyPenalty: 0,
			detailZh: langEval.ok ? `语言 ${languages[0] || "-"}` : langEval.detailZh,
			detailEn: langEval.ok ? `${languages[0] || "-"}` : langEval.detailEn,
			fixZh: "在专用浏览器将首选语言设为与代理所在国一致",
			fixEn: "Match navigator.languages to target country",
		},
		{
			id: "sys_locale_ip",
			nameZh: "系统区域格式与 IP 一致",
			nameEn: "System Locale vs IP",
			failTitleZh: sysFailTitleZh,
			failTitleEn: sysFailTitleEn,
			ok: sysEval.ok,
			inDisguise: true,
			inPrivacy: false,
			severity: sysSeverity,
			disguisePenalty: sysEval.ok ? 0 : sysPenalty,
			privacyPenalty: 0,
			detailZh: sysEval.ok
				? `区域格式 ${sysLocale || "-"}`
				: `系统区域 ${sysLocale || "-"} 与出口 ${exitCountry}${sysEval.status === "secondary" ? `（常见 ${sysEval.labelHint}，仅轻微差异）` : " 不符"}`,
			detailEn: sysEval.ok
				? `Locale ${sysLocale || "-"}`
				: `Locale ${sysLocale || "-"} vs ${exitCountry} (${sysEval.labelHint || "-"})`,
			fixZh: "调整系统区域/数字日期格式或使用隔离环境匹配目标地区",
			fixEn: "Align OS regional locale with target region",
		},
		// 大多数网站和风控 SDK 不会跑自建权威 DNS 或 STUN 探测，所以在真人可信度里只算轻度参考；抗追踪隐私视角下，真实 IP 泄露仍然是重点项
		{
			id: "dns_leak",
			nameZh: "递归 DNS 出口干净",
			nameEn: "DNS Leak Check",
			failTitleZh: "海外 DNS 解析疑回落国内",
			failTitleEn: "Global DNS leaked to domestic ISP",
			ok: !dnsLeakFlag,
			pending: dnsPending,
			inDisguise: true,
			inPrivacy: true,
			severity: "med",
			disguisePenalty: 6,
			privacyPenalty: 12,
			detailZh: dnsDetailZh,
			detailEn: dnsDetailEn,
			fixZh: "在代理客户端启用 Fake-IP 或远程 DNS 解析，禁用系统本地 DNS 回退",
			fixEn: "Enable remote DNS / Fake-IP in proxy client",
		},
		{
			id: "split_consistency",
			nameZh: "多站点统一出口检查",
			nameEn: "Multi-Site Exit",
			failTitleZh: "多站分流出口 IP 不一致",
			failTitleEn: "Multiple exit IPs seen across websites",
			ok: uniqueSplitIps <= 1,
			inDisguise: true,
			inPrivacy: false,
			severity: "med",
			disguisePenalty: uniqueSplitIps >= 3 ? 10 : 8,
			privacyPenalty: 0,
			detailZh: uniqueSplitIps > 1 ? `36 站共检出 ${uniqueSplitIps} 组跨区/多节点出口` : "多站点出口一致（含同区原生双栈）",
			detailEn: uniqueSplitIps > 1 ? `${uniqueSplitIps} distinct exit groups observed` : "Uniform exit",
			fixZh: "若需对齐当地直连特征可临时切为全局单出口，避免跨站多 IP 关联",
			fixEn: "Use uniform global exit if avoiding multi-IP correlation",
		},
		// 大多数网站和风控 SDK 不会跑自建权威 DNS 或 STUN 探测，所以在真人可信度里只算轻度参考；抗追踪隐私视角下，真实 IP 泄露仍然是重点项
		{
			id: "webrtc_leak",
			nameZh: "WebRTC 真实 IP 防护",
			nameEn: "WebRTC Exposure",
			failTitleZh: rtcLeakedCn
				? "WebRTC 暴露了真实公网 IP"
				: rtcTunExposed
					? "WebRTC 暴露了代理 TUN 虚拟网卡"
					: "WebRTC 暴露了局域网私网 IP",
			failTitleEn: rtcLeakedCn
				? "WebRTC leaked real public IP"
				: rtcTunExposed
					? "WebRTC exposed proxy TUN virtual IP"
					: "WebRTC exposed local LAN IP",
			ok: !rtcLeak,
			pending: rtcPending,
			inDisguise: true,
			inPrivacy: true,
			severity: rtcLeakedCn ? "med" : "low",
			disguisePenalty: rtcLeakedCn ? 8 : rtcTunExposed ? 3 : 2,
			privacyPenalty: rtcLeakedCn ? 14 : rtcTunExposed ? 6 : 6,
			detailZh: rtcPending
				? "正在向 4 组 STUN 发起 ICE 探测..."
				: rtcLeak
					? rtcLeakedCn
						? `暴露非代理公网地址 (${rtcPub})`
						: rtcTunExposed
							? "暴露 198.18/19 代理虚拟网卡段（未漏公网 IP）"
							: `暴露 ${rtcLocalCount} 个局域网私网地址（未漏公网 IP）`
					: rtcCleanDetailZh,
			detailEn: rtcPending
				? "Running ICE checks on 4 STUN servers..."
				: rtcLeak
					? rtcLeakedCn
						? `Leaked direct public IP (${rtcPub})`
						: rtcTunExposed
							? "Exposed 198.18/19 proxy TUN IP (no public leak)"
							: `Exposed ${rtcLocalCount} LAN private IP (no public leak)`
					: rtcCleanDetailEn,
			fixZh: "禁用浏览器非代理 UDP（WebRTC mDNS/Disable non-proxied UDP）或走 TUN 模式",
			fixEn: "Disable non-proxied WebRTC UDP",
		},
		{
			id: "rtt_anomaly",
			nameZh: "连接端直连核验 (双层 RTT 剪刀差)",
			nameEn: "Connection Relay (RTT Gap)",
			failTitleZh: `替你开连接的是中转 / 代理机器，不是你的 ${uaMeta.os}`,
			failTitleEn: `A proxy/relay opened this connection, not your ${uaMeta.os}`,
			ok: connProbe.status !== "proxy_suspected",
			inDisguise: true,
			inPrivacy: false,
			severity: "high",
			disguisePenalty: 12,
			privacyPenalty: 0,
			detailZh:
				connProbe.status === "proxy_suspected"
					? `边缘握手 ${connProbe.edgeRtt} ms vs 浏览器往返 ${connProbe.httpRtt} ms（剪刀差 +${connProbe.gapMs} ms）`
					: connProbe.status === "direct_likely"
						? `边缘握手 ${connProbe.edgeRtt} ms vs 浏览器往返 ${connProbe.httpRtt} ms（两层延迟贴合）`
						: connProbe.isLocalDev
							? "本地预览模式（双层握手剪刀差需在公网边缘节点实测）"
							: "边缘握手探针暂未返回有效样本（公网高抖动）",
			detailEn:
				connProbe.status === "proxy_suspected"
					? `Edge TCP/QUIC ${connProbe.edgeRtt} ms vs Browser HTTP ${connProbe.httpRtt} ms (gap +${connProbe.gapMs} ms)`
					: connProbe.status === "direct_likely"
						? `Edge ${connProbe.edgeRtt} ms vs Browser ${connProbe.httpRtt} ms (matched)`
						: connProbe.isLocalDev
							? "Local preview mode (requires public edge PoP)"
							: "Edge handshake RTT unavailable",
			fixZh: "此特征源自远程代理代发 TCP 握手，使用远程代理架构时客观存在且会封顶真实度评分",
			fixEn: "Transport-layer RTT gap inherent to remote proxy relays; caps authenticity below S tier",
		},
		{
			id: "clock_skew",
			nameZh: "客户端时钟同步精度",
			nameEn: "Client Clock Sync",
			failTitleZh: "客户端与边缘时间差过大",
			failTitleEn: "Client clock skew exceeds 5s",
			ok: !clockSkewFlag,
			inDisguise: true,
			inPrivacy: false,
			severity: "med",
			disguisePenalty: 8,
			privacyPenalty: 0,
			detailZh: serverSkewMs !== null ? `时钟偏差 ${serverSkewMs} ms${clockSkewFlag ? "（偏移超过 5 秒易生疑）" : "（同步准确）"}` : "待同步服务器时间",
			detailEn: serverSkewMs !== null ? `Clock skew ${serverSkewMs} ms` : "Pending clock sync",
			fixZh: "开启系统自动网络对时 (NTP)，避免本地系统时间滞后或超前",
			fixEn: "Enable automatic OS NTP clock sync",
		},
		{
			id: "proxy_hdr",
			nameZh: "HTTP 代理头隐藏",
			nameEn: "No Proxy Headers",
			failTitleZh: "请求头泄露了透明代理字段",
			failTitleEn: "Transparent proxy headers present",
			ok: !proxyHeaderPresent,
			inDisguise: true,
			inPrivacy: true,
			severity: "high",
			disguisePenalty: 12,
			privacyPenalty: 10,
			detailZh: proxyHeaderPresent ? `请求头含 ${hdrs.via ? "Via" : "Forwarded"}` : "未携带 Via / Forwarded 等透明代理头",
			detailEn: proxyHeaderPresent ? "Via/Forwarded header present" : "Clean request headers",
			fixZh: "避免使用透明 HTTP 代理，改用加密隧道代理",
			fixEn: "Avoid transparent HTTP proxies adding Via headers",
		},
		{
			id: "dc_ip",
			nameZh: "非高风控机房 IDC IP",
			nameEn: "Residential / Non-DC IP",
			failTitleZh: dcFailMildBroadcast ? "出口属于跨国广播 IP 段" : "当前使用的是高风控机房 IP",
			failTitleEn: dcFailMildBroadcast ? "Cross-region broadcast IP range" : "Datacenter / hosting IP detected",
			ok: !isDcExit && !dcFailMildBroadcast,
			inDisguise: true,
			inPrivacy: false,
			severity: isDcExit ? "high" : dcFailMildBroadcast ? "low" : "high",
			disguisePenalty: isDcExit ? 14 : dcFailMildBroadcast ? 4 : 0,
			privacyPenalty: 0,
			detailZh: isDcExit
				? `当前代理出口属于机房 IDC 段 (${exitAsn})`
				: dcFailMildBroadcast
					? `非机房属性，但注册地 (${exitRegisteredCountry || "-"}) 与使用地 (${exitCountry || "-"}) 不一致`
					: `当前出口类型：${exitIpType || "非机房/待定"}`,
			detailEn: isDcExit
				? `Hosting ASN (${exitAsn})`
				: dcFailMildBroadcast
					? `Non-DC broadcast (${exitRegisteredCountry || "-"} -> ${exitCountry || "-"})`
					: `IP type: ${exitIpType || "non-DC / pending"}`,
			fixZh: "高风控业务建议使用住宅/原生移动家宽节点",
			fixEn: "Use clean residential/ISP node for strict sites",
		},
		{
			id: "ua_consistency",
			nameZh: "UA 与平台信息一致",
			nameEn: "UA / Platform Match",
			failTitleZh: "UA 与系统底层平台自相矛盾",
			failTitleEn: "User-Agent conflicts with platform",
			ok: !uaVsPlatformMismatch,
			inDisguise: true,
			inPrivacy: false,
			severity: "high",
			disguisePenalty: 12,
			privacyPenalty: 0,
			detailZh: uaVsPlatformMismatch ? "UA 字符串与 navigator.platform / CH 头矛盾" : `${uaMeta.os} · ${uaMeta.browser}`,
			detailEn: uaVsPlatformMismatch ? "UA mismatches platform hints" : `${uaMeta.os} · ${uaMeta.browser}`,
			fixZh: "不要单独修改 User-Agent，需与 Client Hints 保持一致",
			fixEn: "Sync User-Agent with Sec-CH-UA headers",
		},
		{
			id: "api_tamper",
			nameZh: "原生 API 无 Hook 篡改",
			nameEn: "No Native API Hooks",
			failTitleZh: "指纹原型函数疑似被强行改写",
			failTitleEn: "Browser API prototypes tampered",
			ok: apiSuspects.length === 0,
			inDisguise: true,
			inPrivacy: false,
			severity: "high",
			disguisePenalty: 14,
			privacyPenalty: 0,
			detailZh: apiSuspects.length ? `检出非原生重写: ${apiSuspects.join(", ")}` : "核心指纹函数均保持 [native code]",
			detailEn: apiSuspects.length ? `Non-native: ${apiSuspects.join(", ")}` : "Native prototypes intact",
			fixZh: "避免使用简陋的 JS 注入改指纹扩展，改用浏览器原生防关联隔离",
			fixEn: "Avoid crude JS prototype spoofing extensions",
		},
		{
			id: "fp_browser",
			nameZh: "无虚拟化 / 指纹环境异常",
			nameEn: "Clean Hardware / No VM Clues",
			failTitleZh: "检出虚拟化或异常硬件指纹组合",
			failTitleEn: "Virtual/software renderer or VM hints detected",
			ok: !fpBrowserFlag,
			inDisguise: true,
			inPrivacy: false,
			severity: "med",
			disguisePenalty: 10,
			privacyPenalty: 0,
			detailZh: fpBrowserFlag ? `硬件驱动表现异常 (${gpuShort})` : `硬件组合自然 (${gpuShort})`,
			detailEn: fpBrowserFlag ? `Software/VM renderer (${gpuShort})` : `Hardware profile normal (${gpuShort})`,
			fixZh: "启用真实硬件加速渲染，避免露馅的 SwiftShader / 异常低配虚拟环境",
			fixEn: "Enable hardware WebGL acceleration on normal profiles",
		},
		{
			id: "automation",
			nameZh: "无自动化工具痕迹",
			nameEn: "No Automation Signals",
			failTitleZh: "检出 WebDriver 自动化脚本特征",
			failTitleEn: "Automated WebDriver session detected",
			ok: !webdriver,
			inDisguise: true,
			inPrivacy: false,
			severity: "high",
			disguisePenalty: 18,
			privacyPenalty: 0,
			detailZh: webdriver ? "navigator.webdriver 为 true（易被判定爬虫/脚本）" : "未触发 webdriver 自动化标记",
			detailEn: webdriver ? "navigator.webdriver is true" : "No webdriver flag",
			fixZh: "使用正常用户浏览器会话访问目标网站",
			fixEn: "Browse using standard non-automated profile",
		},
		{
			id: "canvas_noise",
			nameZh: "Canvas 防指纹噪声保护",
			nameEn: "Canvas Anti-Fingerprint",
			ok: canvas.noisy,
			inDisguise: false,
			inPrivacy: true,
			severity: "high",
			disguisePenalty: 0,
			privacyPenalty: 16,
			failTitleZh: "Canvas 渲染指纹固定可被追踪",
			failTitleEn: "Canvas hash static & trackable",
			detailZh: canvas.noisy ? "已开启随机 Canvas 噪声（每次绘制结果不同）" : "Canvas 渲染哈希固定可被跨站追踪",
			detailEn: canvas.noisy ? "Randomized canvas noise active" : "Static canvas hash (trackable)",
			fixZh: "注重防追踪时可在 Firefox/Brave 开启严密指纹防护",
			fixEn: "Enable anti-fingerprinting randomization for stronger privacy",
		},
		{
			id: "tracking_shield",
			nameZh: "追踪防护信号 & 广告屏蔽",
			nameEn: "GPC / AdBlock Shield",
			ok: adBlock || Boolean(navigator.globalPrivacyControl) || dnt === "1",
			inDisguise: false,
			inPrivacy: true,
			severity: "med",
			disguisePenalty: 0,
			privacyPenalty: 12,
			failTitleZh: "未开启广告拦截或 GPC 隐私保护",
			failTitleEn: "No AdBlock or GPC shield active",
			detailZh: `AdBlock=${adBlock ? "已启用" : "未检出"} · GPC=${gpc} · DNT=${dnt}`,
			detailEn: `AdBlock=${adBlock ? "Yes" : "No"} · GPC=${gpc}`,
			fixZh: "建议配合 uBlock Origin 与开启 GPC（Global Privacy Control）减少第三方追踪脚本",
			fixEn: "Enable uBlock Origin & Global Privacy Control",
		},
		{
			id: "privacy_sandbox",
			nameZh: "关闭免 Cookie 追踪接口 (Topics / SharedStorage)",
			nameEn: "Privacy Sandbox Ad APIs Disabled",
			ok: !hasPrivacySandbox,
			inDisguise: false,
			inPrivacy: true,
			severity: "med",
			disguisePenalty: 0,
			privacyPenalty: 10,
			failTitleZh: "开放了 Topics / SharedStorage 免 Cookie 追踪接口",
			failTitleEn: "Chrome Privacy Sandbox ad APIs exposed",
			detailZh: hasPrivacySandbox ? "浏览器向广告商开放了免 Cookie 兴趣画像与跨站存储接口" : "未暴露 Topics / SharedStorage 广告接口",
			detailEn: hasPrivacySandbox ? "browsingTopics / sharedStorage ad APIs exposed" : "No Privacy Sandbox ad APIs exposed",
			fixZh: "在浏览器隐私设置中关闭广告隐私 (Topics / 网站建议广告) 或换用防追踪浏览器",
			fixEn: "Disable Ad Privacy (Topics / Site-suggested ads) in browser settings",
		},
	];

	// 连接协议明细（信息展示，不计入暴露分）
	const protocolInfo = [
		{
			id: "http_proto",
			nameZh: "HTTP 传输协议",
			nameEn: "HTTP Protocol",
			ok: /3|h3/i.test(edge.httpProtocol || ""),
			valZh: edge.httpProtocol ? (/3|h3/i.test(edge.httpProtocol) ? `${edge.httpProtocol} (QUIC 已启用)` : `${edge.httpProtocol} (TCP 多路复用)`) : "本地调试协议",
			valEn: edge.httpProtocol || "Local preview",
		},
		{
			id: "tls_ver",
			nameZh: "TLS 安全版本",
			nameEn: "TLS Version",
			ok: /1\.3/i.test(edge.tlsVersion || ""),
			valZh: edge.tlsVersion || "-",
			valEn: edge.tlsVersion || "-",
		},
		{
			id: "tls_cipher",
			nameZh: "密码套件",
			nameEn: "TLS Cipher Suite",
			ok: Boolean(edge.tlsCipher && edge.tlsCipher !== "-"),
			valZh: edge.tlsCipher || "-",
			valEn: edge.tlsCipher || "-",
		},
		{
			id: "edge_colo",
			nameZh: "边缘接入节点",
			nameEn: "Edge PoP",
			ok: Boolean(edge.colo && edge.colo !== "-"),
			valZh: `CF ${edge.colo || "-"}${rttMs !== null ? ` · ${rttMs} ms` : ""}`,
			valEn: `CF ${edge.colo || "-"}${rttMs !== null ? ` · ${rttMs} ms` : ""}`,
		},
	];

	// 分类汇总所有 6 大探测项明细（当本站走直连分流而海外走代理时，边缘节点条目严格展示边缘实际归属）
	const edgeOwnIp = !edge.isLocalPreviewFallback && !edge.failed && edge.ip ? edge.ip : bestOverIp || edge.ip || "-";
	const edgeMatchesExit = !bestOverIp || !edgeOwnIp || edgeOwnIp === "-" || edgeOwnIp === bestOverIp;
	const edgeOwnCc = String(edge.countryCode || edge.country || (!bestOverIp || edgeMatchesExit ? exitCountry : "") || "").toUpperCase();
	const edgeLocClean =
		String(exitLocationFull || edge.location || "")
			.split(/\s*·\s*/)
			.filter((part, idx, arr) => part && part !== "-" && arr.findIndex((p) => p.trim().toLowerCase() === part.trim().toLowerCase()) === idx)
			.join(" · ") || "-";
	const edgeOwnLoc =
		String((edgeMatchesExit ? exitLocationFull : "") || edge.location || "")
			.split(/\s*·\s*/)
			.filter((part, idx, arr) => part && part !== "-" && arr.findIndex((p) => p.trim().toLowerCase() === part.trim().toLowerCase()) === idx)
			.join(" · ") || "-";
	const effectiveExitAsn = geoDetail?.asn || activeIntel?.asn || (edgeMatchesExit ? edge.asn : "") || edge.asn || "-";
	const effectiveExitProvider = activeIntel?.isp || activeIntel?.org || geoDetail?.isp || geoDetail?.org || effectiveExitAsn || "-";
	const edgeSubLine = !edgeMatchesExit
		? `${edgeOwnLoc} · 海外代理出口另见 ${bestOverIp}${exitCountry ? ` (${exitCountry})` : ""}`
		: edgeLocClean;
	const connSubLine =
		connProbe.status === "unavailable"
			? connProbe.isLocalDev
				? `HTTP 往返 ${connProbe.httpRtt ?? "-"} ms · 本地直连无公网 TCP 握手样本`
				: `HTTP 往返 ${connProbe.httpRtt ?? "-"} ms · 未拿到 CF 握手耗时样本`
			: `边缘握手 ${connProbe.edgeRtt} ms vs 浏览器往返 ${connProbe.httpRtt} ms · 剪刀差 +${connProbe.gapMs} ms (${connProbe.ratio}x)${
					!edgeMatchesExit && connProbe.status === "direct_likely"
						? `（当前直连本站边缘，海外站经分流走 ${exitCountry || "代理"} 出口）`
						: ""
				}`;
	const asnSubLine =
		!edgeMatchesExit && effectiveExitAsn && effectiveExitAsn !== "-" && effectiveExitAsn !== edge.asn
			? `CF Edge: ${edge.colo || "-"} · 海外出口: ${effectiveExitAsn}`
			: `CF Edge: ${edge.colo || "-"}`;

	const groups = [
		{
			id: "server",
			titleZh: "一、服务器与网络所见",
			titleEn: "1. Server & Network Seen",
			items: [
				{
					name: "边缘节点所见 IP",
					rarity: "常见",
					prefixHtml: renderCountryFlagSvg(edgeMatchesExit ? exitCountry || edgeOwnCc : edgeOwnCc),
					val: edgeMatchesExit ? edge.ip || bestOverIp || "-" : edgeOwnIp,
					sub: edgeSubLine,
					src: "CF-Connecting-IP",
				},
				{
					name: "实际连接端识别 (双层 RTT)",
					rarity: connProbe.status === "proxy_suspected" ? "独一份" : "常见",
					prefixHtml: connProbe.status === "proxy_suspected" ? renderProxyNodeIconSvg() : renderOsIconSvg(uaMeta.os),
					val:
						connProbe.status === "proxy_suspected"
							? `中转 / 代理节点代连（非本机 ${uaMeta.os}）`
							: connProbe.status === "direct_likely"
								? `疑似本机 ${uaMeta.os} 直连`
								: connProbe.isLocalDev
									? "仅公网边缘节点可用（当前本地调试）"
									: "边缘握手探针暂未返回",
					sub: connSubLine,
					src: "CF clientTcpRtt vs /api/ping",
				},
				{ name: "运营商 ASN", rarity: "常见", val: edge.asn || effectiveExitAsn || "-", sub: asnSubLine, src: "request.cf.asn" },
				{ name: "协议与 TLS 套件", rarity: "常见", val: `${edge.httpProtocol || "-"} / ${edge.tlsVersion || "-"}`, sub: edge.tlsCipher || "-", src: "request.cf.tlsCipher" },
				{ name: "时钟偏差 (客户端-服务器)", rarity: "常见", val: serverSkewMs !== null ? `${serverSkewMs} ms` : "-", sub: Math.abs(serverSkewMs || 0) > 5000 ? "时钟偏移较大" : "时间同步正常", src: "Date.now()" },
				{ name: "代理头 (Via / Forwarded)", rarity: proxyHeaderPresent ? "少见" : "常见", val: proxyHeaderPresent ? `${hdrs.via || hdrs.forwarded}` : "无透明代理头", sub: "HTTP Header", src: "Request Headers" },
				{
					name: "WebRTC 暴露",
					rarity: rtcLeak ? "少见" : "常见",
					val: rtcPending
						? "探测中..."
						: rtcLeak
							? `${rtcLocalCount} 内网 / ${rtcPub || "-"}`
							: rtcHasMdns
								? "mDNS 保护生效"
								: rtcPublicEntries.length > 0
									? `反射 IP 匹配出口 (${rtcPub})`
									: "STUN 无暴露候选",
					sub: rtcPending
						? "正在向 4 组 STUN 发起探测"
						: rtc?.candidates?.length
							? `${rtcStunCount} 路 STUN · 共 ${rtc.candidates.length} 个 ICE 候选`
							: `${rtcStunCount} 路 STUN · 无活跃候选`,
					src: "RTCPeerConnection",
				},
				{
					name: "递归 DNS 出口",
					rarity: dnsLeakFlag ? "少见" : "常见",
					val: dnsLeakFlag
						? `疑回落国内 (${leakedDnsItem.ip})`
						: dnsPending && overDnsItems.length === 0
							? "探测中..."
							: dnsFailed
								? "海外探针超时"
								: dnsDomesticOnly
									? `仅国内 DNS (${dnsItems[0]?.ip || "-"})`
									: firstOverDns
										? `${firstOverDns.ip}${dnsIspClean}`
										: "待测",
					sub: dnsDetailZh,
					src: "EDNS / Fastly / Surfshark",
				},
			],
		},
		{
			id: "headers",
			titleZh: "二、浏览器发送的请求头",
			titleEn: "2. HTTP Request Headers",
			items: [
				{ name: "User-Agent", rarity: "常见", val: hdrs.userAgent || ua, sub: `${uaMeta.os} · ${uaMeta.browser}`, src: "Header / navigator" },
				{ name: "Accept-Language", rarity: "常见", val: hdrs.acceptLanguage || languages.join(", "), sub: "服务器直接读取语言偏好", src: "Accept-Language" },
				{ name: "Sec-CH-UA 品牌", rarity: "常见", val: hdrs.secChUa || "未发送", sub: hdrs.secChUaPlatform || "-", src: "Client Hints" },
				{ name: "Accept-Encoding", rarity: "常见", val: hdrs.acceptEncoding || "-", sub: "压缩算法特征", src: "Accept-Encoding" },
				{ name: "DNT / Sec-GPC", rarity: "少见", val: `DNT=${hdrs.dnt || "-"} · GPC=${hdrs.secGpc || gpc}`, sub: "隐私拒绝追踪信号", src: "Privacy Headers" },
			],
		},
		{
			id: "locale",
			titleZh: "三、语言、时区与地区特征",
			titleEn: "3. Locale & Timezone",
			items: [
				{ name: "系统时区 (Intl)", rarity: "常见", val: tz, sub: `UTC 偏移 ${-new Date().getTimezoneOffset() / 60} 小时`, src: "Intl.DateTimeFormat" },
				{ name: "浏览器语言列表", rarity: "常见", val: languages.join(", "), sub: `区域: ${intlOpts.locale || "-"}`, src: "navigator.languages" },
				{ name: "时钟制式与历法", rarity: "常见", val: `${hourCycle} · ${intlOpts.calendar || "gregory"}`, sub: intlOpts.numberingSystem || "latn", src: "Intl.resolvedOptions" },
				{ name: "朗读语音 (TTS) 数量", rarity: voicesCount > 40 ? "少见" : "常见", val: `${voicesCount} 个可用语音包`, sub: "不同系统版本 TTS 库数量差异明显", src: "speechSynthesis" },
			],
		},
		{
			id: "fingerprint",
			titleZh: "四、核心指纹哈希与防追踪",
			titleEn: "4. Core Fingerprints",
			items: [
				{ name: "综合浏览器指纹 ID", rarity: "独一份", val: fingerprintId, sub: "仅限同一浏览环境组合摘要", src: "SHA-256" },
				{ name: "跨浏览器硬件编号", rarity: "少见", val: crossHwHash, sub: "屏幕 + 核心 + GPU + 字体哈希", src: "Cross-Browser" },
				{ name: "Canvas 2D 指纹", rarity: canvas.noisy ? "少见" : "常见", val: canvas.hash, sub: canvas.noisy ? "检出防指纹随机噪声" : "渲染稳定", src: "CanvasRenderingContext2D" },
				{ name: "WebGL 渲染哈希", rarity: "少见", val: webgl.hash, sub: `${webgl.extCount} 个扩展 · 最大纹理 ${webgl.maxTextureSize || "-"}`, src: "WebGL" },
				{ name: "Audio 音频上下文指纹", rarity: "少见", val: audio.hash, sub: audio.supported ? `采样特征和 ${audio.sum}` : "被拦截或不支持", src: "OfflineAudioContext" },
				{ name: "已识别系统字体", rarity: fonts.count > 16 ? "少见" : "常见", val: `${fonts.count} / ${COMMON_TEST_FONTS.length} (${fonts.hash})`, sub: fonts.list.slice(0, 6).join(", ") || "-", src: "Canvas measureText" },
				{ name: "Math / DOMRect 指纹", rarity: "常见", val: `${mathHash} / ${domRectHash}`, sub: "JS 浮点引擎与排版引擎微小差异", src: "Math & getBoundingClientRect" },
				{ name: "API Hook / 篡改检测", rarity: apiSuspects.length ? "独一份" : "常见", val: apiSuspects.length ? apiSuspects.join(", ") : "无异常篡改", sub: "校验关键原型 toString", src: "Function.toString" },
			],
		},
		{
			id: "device",
			titleZh: "五、硬件与屏幕显示环境",
			titleEn: "5. Device & Display",
			items: [
				{ name: "操作系统与架构", rarity: "常见", prefixHtml: renderOsIconSvg(uaMeta.os), val: `${uaMeta.os} ${highEntropy.platformVersion || ""}`.trim(), sub: `${highEntropy.architecture || navigator.platform || "-"} ${highEntropy.bitness || ""}`.trim(), src: "userAgentData" },
				{ name: "屏幕分辨率 / 刷新率", rarity: refreshHz > 75 ? "少见" : "常见", val: `${screen.width}×${screen.height} @ ${window.devicePixelRatio || 1}x`, sub: `实测 ${refreshHz} Hz · 色深 ${screen.colorDepth}bit · ${p3Color}`, src: "screen + rAF" },
				{ name: "显卡型号 (GPU)", rarity: webgl.isVm ? "独一份" : "常见", val: gpuShort, sub: `${webgl.vendor || "-"}${webgl.isVm ? " [疑似虚拟机/软渲染]" : ""} · 原始驱动: ${webgl.renderer}`, src: "WEBGL_debug_renderer" },
				{ name: "CPU 核心 / 设备内存", rarity: "常见", val: `${cores} 线程 / ${memory}`, sub: `可用窗口 ${window.innerWidth}×${window.innerHeight}`, src: "navigator.hardware" },
				{ name: "媒体硬件与电源", rarity: "常见", val: devicesSummary, sub: `电池: ${batteryText}`, src: "mediaDevices / Battery" },
				{ name: "网络状况与存储配额", rarity: "常见", val: netConnText, sub: `可用配额 ${storageQuota}`, src: "connection / storage" },
			],
		},
		{
			id: "privacy",
			titleZh: "六、浏览器隐私与脚本特征",
			titleEn: "6. Privacy & Scripts",
			items: [
				{ name: "自动化 (WebDriver)", rarity: webdriver ? "独一份" : "常见", val: webdriver ? "已检出 (true)" : "正常会话 (false)", sub: "反爬虫关键字段", src: "navigator.webdriver" },
				{ name: "广告拦截与深色偏好", rarity: "常见", val: `AdBlock: ${adBlock ? "已启用" : "未检出"}`, sub: `系统配色偏好: ${prefersDark ? "Dark" : "Light"}`, src: "Bait DOM / matchMedia" },
				{ name: "Cookie 与本地存储", rarity: "常见", val: `Cookie=${cookieEnabled ? "开启" : "禁用"}`, sub: `localStorage=${typeof localStorage !== "undefined" ? "可用" : "受限"} · IndexedDB=${typeof indexedDB !== "undefined" ? "可用" : "受限"}`, src: "Storage APIs" },
				{ name: "Privacy Sandbox 免Cookie接口", rarity: "常见", val: `Topics=${typeof document.browsingTopics === "function" ? "开放" : "无"} · SharedStorage=${typeof window.sharedStorage !== "undefined" ? "开放" : "无"}`, sub: "Chrome 广告沙盒 API 开放度", src: "Chrome Privacy Sandbox" },
			],
		},
	];

	const totalItems = groups.reduce((s, g) => s + g.items.length, 0);

	return {
		fingerprintId,
		crossHwHash,
		totalItems,
		uaMeta,
		highEntropy,
		gpuShort,
		deviceTierZh: deviceTier.zh,
		deviceTierEn: deviceTier.en,
		tz,
		sysLocale: intlOpts.locale || "",
		hourCycle,
		languages,
		cores,
		memory,
		refreshHz,
		p3Color,
		prefersDark,
		batteryText,
		localHour: new Date().getHours(),
		hasPrivacySandbox,
		canvas,
		webgl,
		audio,
		fonts,
		adBlock,
		webdriver,
		gpc,
		dnt,
		exitCountry,
		exitRegion,
		exitCounty,
		exitCity,
		exitDistrict,
		exitSubdivisions,
		exitLocationFull,
		exitAsn: effectiveExitAsn,
		exitProvider: effectiveExitProvider,
		uniqueSplitIps,
		dnsLeakFlag,
		dnsPending,
		rtcLeak,
		rtcPending,
		rtcLeakedCountry,
		isDcExit,
		exitIpType,
		exitRegisteredCountry,
		exitIsBroadcast,
		exitAnycast,
		serverSkewMs,
		connProbe,
		checks,
		protocolInfo,
		groups,
	};
}

const DISGUISE_GRADE_TIERS = [
	{ min: 95, grade: "S", tone: "excellent", descZh: "当地原生真人", descEn: "Native Local Human" },
	{ min: 82, grade: "A", tone: "good", descZh: "高拟真全局代理", descEn: "High-Fidelity Global Proxy" },
	{ min: 68, grade: "B", tone: "warn", descZh: "常规代理特征", descEn: "Standard Proxy Traits" },
	{ min: 52, grade: "C", tone: "orange", descZh: "明显伪装破绽", descEn: "Clear Spoofing Flaws" },
	{ min: 0, grade: "D", tone: "danger", descZh: "严重穿帮 / 脚本环境", descEn: "Severe Exposure / Bot Clues" },
];

const PRIVACY_GRADE_TIERS = [
	{ min: 95, grade: "S", tone: "excellent", descZh: "强抗追踪隐身", descEn: "Stealth Anti-Tracking" },
	{ min: 82, grade: "A", tone: "good", descZh: "隐私防护良好", descEn: "Strong Privacy Shield" },
	{ min: 68, grade: "B", tone: "warn", descZh: "基础拦截防护", descEn: "Basic Tracking Block" },
	{ min: 52, grade: "C", tone: "orange", descZh: "指纹裸奔易追踪", descEn: "Trackable Raw Fingerprint" },
	{ min: 0, grade: "D", tone: "danger", descZh: "隐私严重暴露", descEn: "Severe Privacy Exposure" },
];

/**
 * 基于双视角（真人可信度 vs 抗追踪隐私）计算暴露数与 S/A/B/C/D 五档客观评级：
 * 真人可信度以风控反作弊识别当地自然人的严格标准计分（S 仅限当地原生直连，远程代理 RTT 剪刀差封顶 A）；
 * 抗追踪隐私独立衡量跨站指纹、广告拦截信号、Topics 接口及地址防泄露能力。
 */
export function evaluateDisguiseScore(checks, mode = "disguise") {
	const WEIGHT_BY_SEVERITY = { high: 14, med: 8, low: 5 };
	const isPrivacy = mode === "privacy";
	let penalty = 0;
	let exposedCount = 0;
	let activeCount = 0;
	const evaluated = [];

	for (const c of checks) {
		const active = isPrivacy ? Boolean(c.inPrivacy) : Boolean(c.inDisguise);
		const rawPenalty = isPrivacy ? c.privacyPenalty : c.disguisePenalty;
		const weight =
			typeof rawPenalty === "number"
				? rawPenalty
				: typeof c.penalty === "number"
					? c.penalty
					: WEIGHT_BY_SEVERITY[c.severity] || 8;
		const failed = !c.ok;
		if (active) {
			activeCount += 1;
			if (failed) {
				exposedCount += 1;
				penalty += weight;
			}
		}
		evaluated.push({ ...c, active, weight, failed });
	}

	const score = Math.max(0, Math.min(100, 100 - penalty));
	const tiers = isPrivacy ? PRIVACY_GRADE_TIERS : DISGUISE_GRADE_TIERS;
	const tier = tiers.find((t) => score >= t.min) || tiers[tiers.length - 1];

	const fixFirst = evaluated
		.filter((c) => c.active && c.failed)
		.sort((a, b) => b.weight - a.weight)
		.slice(0, 3);

	return {
		score,
		grade: tier.grade,
		gradeTone: tier.tone,
		gradeDescZh: tier.descZh,
		gradeDescEn: tier.descEn,
		exposedCount,
		activeCount,
		checks: evaluated,
		fixFirst,
	};
}

/**
 * 模拟目标上网国家/地区的一致性校验（区分完全一致 / 轻度合理差异 / 硬性跨区不符）
 */
export function evaluateTargetSimulation(report, targetCc, appState) {
	const cc = targetCc === "AUTO" || !targetCc ? report.exitCountry || "US" : targetCc;
	const profile = COUNTRY_LANG_PROFILES[cc] || { nameZh: cc, nameEn: cc, repTz: "", labelHint: "-" };
	const tzRel = classifyTzRelation(report.tz, cc);
	const tzTier = tzRel === "exact" || tzRel === "unknown" ? "ok" : tzRel === "same_offset" ? "warn" : "bad";
	const langEval = evaluateLanguageCompatibility(report.languages, cc);
	const langTier = langEval.ok ? "ok" : langEval.status === "secondary" ? "warn" : "bad";
	const ipOk = Boolean(report.exitCountry && report.exitCountry === cc);
	const dnsOk = !report.dnsLeakFlag;
	const rtcOk = !report.rtcLeak;

	return {
		cc,
		countryNameZh: profile.nameZh,
		countryNameEn: profile.nameEn,
		items: [
			{
				labelZh: "出口 IP 国家",
				labelEn: "Exit IP",
				ok: ipOk,
				tier: ipOk ? "ok" : "bad",
				current: report.exitCountry || "-",
				expected: cc,
			},
			{
				labelZh: "系统时区",
				labelEn: "Timezone",
				ok: tzTier === "ok",
				tier: tzTier,
				hintZh: "≈ 同偏移不同城市",
				hintEn: "≈ Same UTC offset",
				current: report.tz,
				expected: profile.repTz || cc,
			},
			{
				labelZh: "浏览器语言",
				labelEn: "Language",
				ok: langTier === "ok",
				tier: langTier,
				hintZh: `≈ 常见可用 (首选 ${profile.labelHint})`,
				hintEn: `≈ Acceptable (prefer ${profile.labelHint})`,
				current: report.languages?.[0] || "-",
				expected: profile.labelHint || "-",
			},
			{
				labelZh: "递归 DNS",
				labelEn: "DNS Egress",
				ok: !report.dnsPending && dnsOk,
				tier: report.dnsPending ? "warn" : dnsOk ? "ok" : "bad",
				hintZh: "探测中...",
				hintEn: "Probing...",
				current: report.dnsPending ? "探测中..." : report.dnsLeakFlag ? "混入直连 DNS" : "一致",
				expected: "与出口同向",
			},
			{
				labelZh: "WebRTC 出口",
				labelEn: "WebRTC",
				ok: !report.rtcPending && rtcOk,
				tier: report.rtcPending ? "warn" : rtcOk ? "ok" : "bad",
				hintZh: "STUN 探测中...",
				hintEn: "Probing STUN...",
				current: report.rtcPending ? "探测中..." : report.rtcLeak ? "暴露真实地址" : "无泄露",
				expected: "无直连泄露",
			},
		],
	};
}

export function buildOpenRtbPreview(report, appState) {
	const bestIp = appState.summary?.overseasV4 || appState.edgeProfile?.ip || "0.0.0.0";
	return {
		id: `req-${report.fingerprintId.slice(0, 8)}`,
		device: {
			ua: navigator.userAgent,
			ip: bestIp,
			os: report.uaMeta.os,
			language: report.languages?.[0] || "en",
			w: screen.width,
			h: screen.height,
			pxratio: window.devicePixelRatio || 1,
			geo: {
				country: report.exitCountry || "UNK",
				city: report.exitCity || "-",
			},
			ext: {
				gpu: report.webgl.renderer,
				cores: report.cores,
				timezone: report.tz,
				fp_id: report.fingerprintId,
			},
		},
		user: {
			ext: {
				adblock: report.adBlock,
				gpc: report.gpc,
			},
		},
	};
}

/**
 * 清洗浏览器冗长的 ANGLE/Direct3D 显卡字符串，提取简洁可读的 GPU 型号
 */
export function cleanGpuName(rawRenderer) {
	const raw = String(rawRenderer || "").trim();
	if (!raw || raw === "-") return "未知显卡";
	let cleaned = raw;
	const angleMatch = raw.match(/^ANGLE\s*\((.+)\)$/i);
	if (angleMatch) {
		const parts = angleMatch[1].split(",").map((s) => s.trim()).filter(Boolean);
		if (parts.length >= 2) {
			// 取去掉首段 Vendor 与末尾后端标识后的主要渲染器名
			cleaned = parts.slice(1, parts.length > 2 ? -1 : parts.length).join(" ");
		} else {
			cleaned = angleMatch[1];
		}
	}
	cleaned = cleaned
		.replace(/^ANGLE Metal Renderer:\s*/i, "")
		.replace(/\(0x[0-9a-f]+\)/gi, "")
		.replace(/\bDirect3D\d*\b.*$/i, "")
		.replace(/\bOpenGL\b.*$/i, "")
		.replace(/\bvs_\d+_\d+\b/gi, "")
		.replace(/\bps_\d+_\d+\b/gi, "")
		.replace(/\bD3D\d+\b/gi, "")
		.replace(/\bUnspecified Version\b/gi, "")
		.replace(/\(R\)|\(TM\)/gi, "")
		.replace(/\s+/g, " ")
		.replace(/,\s*$/g, "")
		.trim();
	return cleaned || raw.slice(0, 48);
}

function classifyDeviceTier(gpuShort, cores, refreshHz, isVm) {
	if (isVm) {
		return { zh: "虚拟机 / 软渲染环境", en: "VM / Software Renderer" };
	}
	const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
	if (isMobile) {
		return { zh: "移动便携终端", en: "Mobile Terminal" };
	}
	if (/RTX|RX\s*[67]\d{3}|Apple M[1-4]|Pro|Max|Ultra|Quadro|Radeon Pro/i.test(gpuShort) || Number(cores) >= 12 || Number(refreshHz) >= 120) {
		return { zh: "高性能桌面设备", en: "High-Spec Desktop" };
	}
	return { zh: "标准桌面主机", en: "Standard Desktop" };
}

function escStory(val) {
	return String(val ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

export function formatHashDot(hash) {
	const raw = String(hash || "").trim();
	if (raw.length >= 16) return `${raw.slice(0, 8)}·${raw.slice(8, 16)}`;
	if (raw.length >= 8) return `${raw.slice(0, 4)}·${raw.slice(4, 8)}`;
	return raw || "-";
}

function storyHl(text, variant = "default", why = "", prefixHtml = "", nowrap = false) {
	const titleAttr = why ? ` title="${escStory(why)}"` : "";
	const nowrapCls = nowrap ? " whoami-hl-nowrap" : "";
	return `<span class="whoami-hl is-${variant}${nowrapCls}"${titleAttr}>${prefixHtml}${escStory(text)}</span>`;
}

/**
 * 构建 4 个语义化用户画像标签徽章
 */
export function buildPersonaBadges(report, disguiseStats, isEn = false) {
	const badges = [];
	const cc = report.exitCountry || "";
	const privacyStats = Array.isArray(report.checks)
		? evaluateDisguiseScore(report.checks, "privacy")
		: { grade: "S", score: 100 };

	if (report.isDcExit) {
		badges.push({ label: isEn ? `DC / Cloud IP (${cc || "-"})` : `机房 / 云 IP (${cc || "-"})`, tone: "warn", icon: "server", flagCc: cc });
	} else if (cc) {
		badges.push({ label: isEn ? `Residential / ISP (${cc})` : `家宽 / 原生出口 (${cc})`, tone: "good", icon: "globe", flagCc: cc });
	} else {
		badges.push({ label: isEn ? "Direct / Local Preview" : "直连 / 本地环境", tone: "neutral", icon: "globe" });
	}

	if (disguiseStats.grade === "S") {
		badges.push({ label: isEn ? "Native Local Persona" : "当地原生真人特征", tone: "good", icon: "shield" });
	} else if (disguiseStats.grade === "A") {
		badges.push({ label: isEn ? "High-Fidelity Proxy" : "高拟真全局代理", tone: "olive", icon: "shield" });
	} else if (disguiseStats.grade === "B") {
		badges.push({
			label: isEn ? `${disguiseStats.exposedCount} Proxy Clue(s)` : `检出 ${disguiseStats.exposedCount} 项代理特征`,
			tone: "warn",
			icon: "alert",
		});
	} else {
		badges.push({
			label: isEn ? `${disguiseStats.exposedCount} Risk Clue(s)` : `检出 ${disguiseStats.exposedCount} 项风控破绽`,
			tone: "danger",
			icon: "alert",
		});
	}

	badges.push({ label: isEn ? report.deviceTierEn : report.deviceTierZh, tone: "blue", icon: "cpu" });

	if (privacyStats.grade === "S" || privacyStats.grade === "A") {
		badges.push({ label: isEn ? "Strong Anti-Tracking" : "强抗追踪防护", tone: "good", icon: "eye" });
	} else if (privacyStats.grade === "B") {
		badges.push({ label: isEn ? "Basic Anti-Tracking" : "基础防追踪", tone: "olive", icon: "eye" });
	} else {
		badges.push({ label: isEn ? "Cross-Site Trackable" : "易被跨站追踪", tone: "warn", icon: "eye" });
	}
	return badges;
}

/**
 * 按「省/州 · 县/郡 · 市/区, 国家（CC）」格式组装精准节点位置，新加坡等无更细区划城邦输出「新加坡, 新加坡（SG）」
 */
export function formatWhoamiNodePlace(report, demoMeta, exitCountry, isEn = false) {
	const cc = String(exitCountry || "").toUpperCase();
	const countryName = demoMeta ? (isEn ? demoMeta.nameEn : demoMeta.nameZh) : cc || (isEn ? "Local Network" : "直连网络");
	if (cc === "SG" || cc === "MC" || cc === "VA") {
		return isEn ? `${countryName}, ${countryName} (${cc})` : `${countryName}, ${countryName}（${cc}）`;
	}
	const skipLower = new Set(
		[countryName, demoMeta?.nameZh, demoMeta?.nameEn, cc, "中华人民共和国", "中国大陆"]
			.filter(Boolean)
			.map((s) => String(s).toLowerCase()),
	);
	const rawParts =
		Array.isArray(report.exitSubdivisions) && report.exitSubdivisions.length
			? report.exitSubdivisions
			: [report.exitRegion, report.exitCounty, report.exitCity, report.exitDistrict];
	const subs = [];
	for (const p of rawParts) {
		const val = String(p || "").trim();
		if (!val || val === "-" || skipLower.has(val.toLowerCase())) continue;
		if (!subs.some((x) => x.toLowerCase() === val.toLowerCase())) subs.push(val);
	}
	if (subs.length === 0) {
		if (cc) {
			return isEn ? `${countryName}, ${countryName} (${cc})` : `${countryName}, ${countryName}（${cc}）`;
		}
		return countryName;
	}
	const subText = isEn ? [...subs].reverse().join(", ") : subs.join(" · ");
	return cc ? (isEn ? `${subText}, ${countryName} (${cc})` : `${subText}, ${countryName}（${cc}）`) : subText;
}

/**
 * 基于目标网站实际可见的多维度信号加权推断“网站眼里的真实归属地”
 * （严格只消费时区、浏览器语言、区域格式、动态降权的出口 IP、协议泄露实锤与字体/时钟特征）
 */
function parseLangLocaleTag(tag) {
	const clean = String(tag || "").trim();
	if (!clean || clean === "-") return { base: "", script: "", region: "" };
	const parts = clean.split(/[-_]/).filter(Boolean);
	const base = (parts[0] || "").toLowerCase();
	let script = "";
	let region = "";
	for (const p of parts.slice(1)) {
		if (/^[A-Za-z]{4}$/.test(p) && !script) script = p[0].toUpperCase() + p.slice(1).toLowerCase();
		else if (/^[A-Za-z]{2}$/.test(p) && !region) region = p.toUpperCase();
	}
	return { base, script, region };
}

/**
 * 按统一权重为浏览器语言 / 系统区域格式打分（scale=1 用于首选语言，scale=0.5 用于系统区域格式）
 */
function applyLanguageSignalScores(tagStr, scale, addScore) {
	const parsed = parseLangLocaleTag(tagStr);
	if (!parsed.base) return parsed;
	if (parsed.base === "zh") {
		const script = classifyChineseScript(tagStr);
		if (script === "zh-hant") {
			addScore("TW", 12 * scale);
			addScore("HK", 12 * scale);
			addScore("MO", 8 * scale);
			addScore("CN", 2 * scale);
		} else {
			addScore("CN", 12 * scale);
			addScore("SG", 7 * scale);
			addScore("MY", 4 * scale);
			addScore("HK", 4 * scale);
			addScore("MO", 4 * scale);
			addScore("TW", 2 * scale);
		}
		return parsed;
	}
	if (parsed.region) {
		const pts = parsed.base === "en" && parsed.region === "US" ? 10 : 18;
		addScore(parsed.region, pts * scale);
		return parsed;
	}
	const singleLangMap = {
		ja: [["JP", 22]],
		ko: [["KR", 22]],
		de: [["DE", 18], ["CH", 4]],
		fr: [["FR", 18], ["CA", 4]],
		nl: [["NL", 18]],
		ru: [["RU", 18]],
		th: [["TH", 20]],
		vi: [["VN", 20]],
		id: [["ID", 20]],
		it: [["IT", 18]],
		pl: [["PL", 20]],
		tr: [["TR", 20]],
		uk: [["UA", 20]],
		en: [["US", 8], ["GB", 6], ["CA", 4], ["AU", 4], ["SG", 4]],
		hi: [["IN", 20]],
		bn: [["BD", 14], ["IN", 8]],
		ta: [["IN", 10], ["SG", 6], ["LK", 6], ["MY", 4]],
		ur: [["PK", 16], ["IN", 6]],
		ms: [["MY", 16], ["SG", 6]],
		tl: [["PH", 20]],
		fil: [["PH", 20]],
		pt: [["BR", 14], ["PT", 10], ["MO", 4]],
		es: [["ES", 10], ["MX", 10], ["AR", 6], ["CO", 5], ["CL", 4], ["US", 4]],
		ar: [["SA", 10], ["EG", 10], ["AE", 8]],
		sv: [["SE", 20]],
		no: [["NO", 20]],
		nb: [["NO", 20]],
		da: [["DK", 20]],
		fi: [["FI", 20]],
		cs: [["CZ", 20]],
		hu: [["HU", 20]],
		ro: [["RO", 20]],
		el: [["GR", 20]],
		he: [["IL", 20]],
	};
	for (const [cc, pts] of singleLangMap[parsed.base] || []) {
		addScore(cc, pts * scale);
	}
	return parsed;
}

/**
 * 基于目标网站实际可见的多维度信号加权推断“网站眼里的真实归属地”：
 * - 出口 IP（基础分 40，按 IP 类型 / 代理迹象 / 广播段 / Anycast 折算，不因时区或语言差异重复扣分）：
 *   residential/mobile ×1.0，business/education/unknown ×0.85，hosting ×0.75；
 *   非机房 IP 检出代理迹象或分流时 ×0.85；广播 IP 乘以 ×0.85 并给注册地 +6；Anycast ×0.5
 * - 系统时区：精确同区 +28；同 UTC 偏移不同城市 +12；跨时区 +0
 * - 浏览器首选语言（中文仅按简繁区分）：zh-hant 给 TW/HK +12, MO +8, CN +2；简中/裸 zh 给 CN +12, SG +7, MY/HK/MO +4, TW +2；
 *   非中文明确地区 +18（en-US 作为全球默认语言按 +10）；无地区按单语种映射；非中文次选不同地区 +4（至多 1 次）
 * - 系统区域格式（sysLocale）：与首选语言同规则但分值减半（×0.5）
 * - 协议泄露实锤：WebRTC 泄露公网归属地 +32；DNS 漏回国内 +20
 * - 字体库与 12 小时制微弱消歧特征（简中常用字库 CN +4, SG +3, HK +2, TW +2；12 小时制 US +2, CA/AU +1）
 */
export function inferWebsitePersonaCountry(report) {
	const scores = new Map();
	const addScore = (cc, pts) => {
		const code = String(cc || "").trim().toUpperCase();
		if (!code || code === "-" || code === "UNK" || !pts) return;
		scores.set(code, (scores.get(code) || 0) + pts);
	};

	const tz = String(report?.tz || "").trim();
	const tzCc = inferCountryByTz(tz);
	const exitCc = String(report?.exitCountry || "").trim().toUpperCase();

	// 1. 出口 IP 权重（最高锚点，按 IP 属性、代理实锤、广播归属与 Anycast 独立折算）
	if (exitCc) {
		const rawIpType = String(report?.exitIpType || "").trim().toLowerCase();
		const effectiveIpType = report?.isDcExit ? "hosting" : rawIpType;
		const typeFactorMap = {
			residential: 1.0,
			mobile: 1.0,
			business: 0.85,
			education: 0.85,
			hosting: 0.75,
		};
		const typeFactor = typeFactorMap[effectiveIpType] ?? 0.85;
		const hasProxySignal = Boolean(
			report?.connProbe?.status === "proxy_suspected" || (report?.uniqueSplitIps || 0) > 1,
		);
		const proxyFactor = effectiveIpType !== "hosting" && hasProxySignal ? 0.85 : 1.0;

		const regCc = String(report?.exitRegisteredCountry || "").trim().toUpperCase();
		const isBroadcast = Boolean(regCc && regCc !== "EU" && (regCc !== exitCc || report?.exitIsBroadcast));
		const broadcastFactor = isBroadcast ? 0.85 : 1.0;
		if (isBroadcast) {
			addScore(regCc, 6);
		}

		const anycastFactor = report?.exitAnycast ? 0.5 : 1.0;
		addScore(exitCc, 40 * typeFactor * proxyFactor * broadcastFactor * anycastFactor);
	}

	// 2. 系统时区（精确同区 +28；同 UTC 偏移不同城市 +12；跨时区 +0）
	if (tzCc) {
		addScore(tzCc, 28);
	}
	if (tz && tz !== "-") {
		for (const cc of Object.keys(COUNTRY_REP_TZ)) {
			if (cc === tzCc) continue;
			if (classifyTzRelation(tz, cc) === "same_offset") {
				addScore(cc, 12);
			}
		}
	}

	// 3. 浏览器首选语言与次选语言（中文仅按简繁区分）
	const langs = Array.isArray(report?.languages) ? report.languages : [];
	const primaryTag = applyLanguageSignalScores(langs[0], 1, addScore);

	// 次选语言含不同明确地区子标签时补充微弱权重（仅计 1 次，中文不再看 zh-SG 等子标签）
	for (const sec of langs.slice(1, 3)) {
		const secTag = parseLangLocaleTag(sec);
		if (secTag.base !== "zh" && secTag.region && secTag.region !== primaryTag.region) {
			addScore(secTag.region, 4);
			break;
		}
	}

	// 4. 系统区域格式（Intl.locale，与首选语言同规则但分值减半）
	applyLanguageSignalScores(report?.sysLocale, 0.5, addScore);

	// 5. 协议泄露实锤（仅发生真实泄露时计入）
	if (report?.rtcLeak && report?.rtcLeakedCountry) {
		addScore(report.rtcLeakedCountry, 32);
	}
	if (report?.dnsLeakFlag) {
		addScore("CN", 20);
	}

	// 6. 字体库与 12 小时制微弱消歧特征
	const fontList = Array.isArray(report?.fonts?.list) ? report.fonts.list : [];
	if (fontList.some((f) => /Microsoft YaHei|SimSun|SimHei|PingFang SC|Noto Sans CJK SC|KaiTi|FangSong/i.test(f))) {
		addScore("CN", 4);
		addScore("SG", 3);
		addScore("HK", 2);
		addScore("TW", 2);
	}
	if (report?.hourCycle === "h11" || report?.hourCycle === "h12") {
		addScore("US", 2);
		addScore("CA", 1);
		addScore("AU", 1);
	}

	const round1 = (n) => Math.round(n * 10) / 10;
	const ranked = Array.from(scores.entries())
		.map(([cc, score]) => ({ cc, score: round1(score) }))
		.sort((a, b) => {
			if (b.score !== a.score) return b.score - a.score;
			if (a.cc === tzCc) return -1;
			if (b.cc === tzCc) return 1;
			if (a.cc === exitCc) return -1;
			if (b.cc === exitCc) return 1;
			return a.cc.localeCompare(b.cc);
		});

	const country = ranked[0]?.cc || exitCc || tzCc || "";
	const runnerUp = ranked[1]?.cc || "";
	const top1 = ranked[0]?.score || 0;
	const top2 = ranked[1]?.score || 0;
	const margin = ranked.length > 1 ? round1(top1 - top2) : round1(top1);
	const confidence = margin >= 12 ? "high" : margin >= 5 ? "medium" : "low";
	const isDifferentFromExit = Boolean(country && exitCc && country !== exitCc);
	return { country, exitCountry: exitCc, isDifferentFromExit, ranked, runnerUp, margin, confidence };
}

/**
 * 生成「网站眼里的你」编辑风大字号六段式拟人侦测简报（含彩色国旗/系统图标与精准节点位置）
 */
export function buildWhoamiStory(report, disguiseStats, isEn = false) {
	const primaryLang = report.languages?.[0] || "zh-CN";
	const tzDisplay = report.tz || "-";
	const exitCountry = String(report.exitCountry || inferCountryByTz(tzDisplay) || "").toUpperCase();
	const persona = inferWebsitePersonaCountry({ ...report, exitCountry });
	const personaCountry = persona.country || exitCountry;
	const demoMeta = COUNTRY_DEMONYM[personaCountry];
	const exitDemoMeta = COUNTRY_DEMONYM[exitCountry];
	const personaFlagHtml = renderCountryFlagSvg(personaCountry);
	const exitFlagHtml = renderCountryFlagSvg(exitCountry);
	const exitPlaceText = formatWhoamiNodePlace(report, exitDemoMeta, exitCountry, isEn);
	const topFix = disguiseStats.fixFirst?.[0];

	// 1. 身份与地域、语言、时间画像（直接给出可靠归属判断，不啰嗦内部算分逻辑）
	const demonymZh = demoMeta ? demoMeta.zh : personaCountry ? `${personaCountry} 地区访客` : "本地直连访客";
	const demonymEn = demoMeta ? demoMeta.en : personaCountry ? `visitor from ${personaCountry}` : "direct local visitor";
	const tzConflict = report.checks?.find((c) => c.id === "tz_ip" && !c.ok);
	const langConflict = report.checks?.find((c) => c.id === "lang_ip" && !c.ok);

	const clockEn = report.hourCycle === "h24" || report.hourCycle === "h23" ? "24-hour clock" : "12-hour clock";
	const clockZh = report.hourCycle === "h24" || report.hourCycle === "h23" ? "24 小时制" : "12 小时制";

	let p1;
	if (persona.isDifferentFromExit && exitCountry) {
		p1 = isEn
			? `To target sites you look more like a ${storyHl(demonymEn, "default", "", personaFlagHtml, true)}, just browsing through a proxy in ${storyHl(exitPlaceText, "warn", "", exitFlagHtml, false)}. Your primary language is <strong>${escStory(primaryLang)}</strong>, OS clock in <strong>${escStory(tzDisplay)}</strong>, using a <strong>${escStory(clockEn)}</strong>.`
			: `在网站眼里，你更像是 ${storyHl(demonymZh, "default", "", personaFlagHtml, true)}，只是当前挂着 ${storyHl(exitPlaceText, "warn", "", exitFlagHtml, false)} 的代理在上网。你的首选语言是 <strong>${escStory(primaryLang)}</strong>，电脑系统时区设在 <strong>${escStory(tzDisplay)}</strong>，习惯 <strong>${escStory(clockZh)}</strong>。`;
	} else if (tzConflict || langConflict) {
		const hasHardLocaleConflict =
			(tzConflict && tzConflict.severity === "high") || (langConflict && langConflict.severity === "high");
		if (hasHardLocaleConflict) {
			p1 = isEn
				? `To target sites you present as a ${storyHl(demonymEn, "default", "", personaFlagHtml, true)}, seen in ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}, though your ${langConflict ? storyHl(`language ${primaryLang}`, "warn") : `<strong>${escStory(primaryLang)}</strong>`} and ${tzConflict ? storyHl(`timezone ${tzDisplay}`, "warn") : `<strong>${escStory(tzDisplay)}</strong>`} show cross-region clues, using a <strong>${escStory(clockEn)}</strong>.`
				: `在网站眼里，你像是 ${storyHl(demonymZh, "default", "", personaFlagHtml, true)}，看到你在 ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}，但浏览器语言 ${langConflict ? storyHl(primaryLang, "warn") : `<strong>${escStory(primaryLang)}</strong>`} 和电脑时区 ${tzConflict ? storyHl(tzDisplay, "warn") : `<strong>${escStory(tzDisplay)}</strong>`} 存在跨区冲突，时间格式为 <strong>${escStory(clockZh)}</strong>。`;
		} else {
			p1 = isEn
				? `To target sites you present as a ${storyHl(demonymEn, "default", "", personaFlagHtml, true)}, seen in ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}, with minor differences in ${langConflict ? storyHl(`language ${primaryLang}`, "warn") : `<strong>${escStory(primaryLang)}</strong>`} / ${tzConflict ? storyHl(`timezone ${tzDisplay}`, "warn") : `<strong>${escStory(tzDisplay)}</strong>`}, using a <strong>${escStory(clockEn)}</strong>.`
				: `在网站眼里，你像是 ${storyHl(demonymZh, "default", "", personaFlagHtml, true)}，看到你在 ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}，仅浏览器语言 ${langConflict ? storyHl(primaryLang, "warn") : `<strong>${escStory(primaryLang)}</strong>`} 或电脑时区 ${tzConflict ? storyHl(tzDisplay, "warn") : `<strong>${escStory(tzDisplay)}</strong>`} 与当地默认习惯略有出入，时间格式为 <strong>${escStory(clockZh)}</strong>。`;
		}
	} else {
		p1 = isEn
			? `To target sites you look like a ${storyHl(demonymEn, "default", "", personaFlagHtml, true)}, seen in ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}. You browse with <strong>${escStory(primaryLang)}</strong>, OS clock in <strong>${escStory(tzDisplay)}</strong>, using a <strong>${escStory(clockEn)}</strong>.`
			: `在网站眼里，你多半是 ${storyHl(demonymZh, "default", "", personaFlagHtml, true)}，看到你在 ${storyHl(exitPlaceText, "default", "", exitFlagHtml, false)}。你的首选语言是 <strong>${escStory(primaryLang)}</strong>，电脑系统时区设在 <strong>${escStory(tzDisplay)}</strong>，习惯 <strong>${escStory(clockZh)}</strong>。`;
	}
	if (persona.confidence === "low" && persona.runnerUp) {
		const runnerDemo = COUNTRY_DEMONYM[persona.runnerUp];
		const runnerUpDemonymZh = runnerDemo ? runnerDemo.zh : `${persona.runnerUp} 地区访客`;
		const runnerUpDemonymEn = runnerDemo ? runnerDemo.en : `visitor from ${persona.runnerUp}`;
		p1 += isEn
			? ` (though a ${escStory(runnerUpDemonymEn)} is almost as plausible)`
			: `（不过与 ${escStory(runnerUpDemonymZh)} 的画像也很接近，这一判断把握不大）`;
	}

	// 2. 客观暴露特征与代理/穿帮证据链
	const osIconHtml = renderOsIconSvg(report.uaMeta.os);
	const proxyIconHtml = renderProxyNodeIconSvg();
	const cp = report.connProbe || { status: "unavailable" };
	const privacyStats = Array.isArray(report.checks)
		? evaluateDisguiseScore(report.checks, "privacy")
		: { score: 100, grade: "S" };

	let headlineAlert;
	let p2;
	if (!topFix) {
		const privNoteZh =
			privacyStats.score < 82
				? `但从抗追踪角度看，当前浏览器易被广告商跨站锁定（抗追踪评级 ${privacyStats.grade} · ${privacyStats.score} 分）。`
				: `同时抗追踪隔离策略也已生效（抗追踪评级 ${privacyStats.grade} · ${privacyStats.score} 分）。`;
		const privNoteEn =
			privacyStats.score < 82
				? `However from an anti-tracking standpoint, browsers without fingerprint noise remain cross-site trackable (Anti-Tracking ${privacyStats.grade} · ${privacyStats.score}).`
				: `Anti-tracking protections are active as well (Anti-Tracking ${privacyStats.grade} · ${privacyStats.score}).`;
		headlineAlert = {
			tone: "good",
			title: isEn
				? "Risk Engine Verdict: Native Direct Local Profile (0 Contradictions)"
				: "风控视角结论：符合当地原生直连真人特征（检出 0 项伪装矛盾）",
			desc: isEn
				? "Network exit, direct handshake timing, timezone, language and WebRTC align with zero proxy or spoofing clues."
				: "网络出口、直连握手延时、系统时区、首选语言与 WebRTC 全部自洽，未检出代理中转或环境篡改痕迹。",
		};
		p2 = isEn
			? `In anti-fraud checks, your ${storyHl("network egress, handshake latency and OS locale match cleanly", "good", "No proxy RTT gap, DNS leak or WebRTC leak detected")} — presenting a standard native local resident profile. ${privNoteEn}`
			: `在反欺诈系统眼里，你的 ${storyHl("网络出口、本机握手延迟、系统时区与语言区域完全自洽", "good", "未检出代理剪刀差、DNS 回落或 WebRTC 泄露")}，未发现代理中转或环境篡改痕迹——属于当地正常居民直连上网的标准画像。${privNoteZh}`;
	} else if (topFix.id === "rtt_anomaly" && cp.status === "proxy_suspected") {
		const rttWhyZh = `边缘握手 ${cp.edgeRtt} ms vs 浏览器往返 ${cp.httpRtt} ms（剪刀差 +${cp.gapMs} ms）`;
		const rttWhyEn = `Edge handshake ${cp.edgeRtt} ms vs browser HTTP ${cp.httpRtt} ms (gap +${cp.gapMs} ms)`;
		const bannerTone = disguiseStats.score >= 68 ? "warn" : "danger";
		headlineAlert = {
			tone: bannerTone,
			title: isEn
				? `Primary Proxy Evidence: Relay connection opened instead of ${report.uaMeta.os} (${disguiseStats.exposedCount} clues)`
				: `核心代理特征：连接由中转 / 代理节点代开，并非本机 ${report.uaMeta.os}（共 ${disguiseStats.exposedCount} 项暴露）`,
			desc: isEn ? `${topFix.detailEn} — ${topFix.fixEn}` : `${topFix.detailZh}。说明：${topFix.fixZh}`,
		};
		p2 = isEn
			? `Clearest proxy evidence is at the transport layer: UA declares ${storyHl(report.uaMeta.os, "default", "Identified from UA & Client Hints", osIconHtml, true)}, yet the edge handshake came from ${storyHl("a relay / proxy machine", "danger", rttWhyEn, proxyIconHtml, true)} — despite aligned locale settings, sites identify proxy routing directly from this L4/HTTP RTT split.`
			: `最明确的代理证据在传输层：UA 声明你在用 ${storyHl(report.uaMeta.os, "default", "由 UA 与 Client Hints 识别", osIconHtml, true)}，但实际与边缘节点完成握手的却是 ${storyHl("另一台中转 / 代理机器", "danger", rttWhyZh, proxyIconHtml, true)}——尽管上层地区设定已对齐，网站凭这一项就能直接判定你走了代理。`;
	} else if (topFix.weight <= 6 && disguiseStats.score >= 82) {
		const tellZh = topFix.failTitleZh || topFix.nameZh;
		const tellEn = topFix.failTitleEn || topFix.nameEn;
		headlineAlert = {
			tone: "warn",
			title: isEn
				? `Overall Cohesive Profile: Minor Regional Nuances (${disguiseStats.exposedCount} mild note(s))`
				: `整体画像高度自洽：仅存在轻微地区或语言习惯差异（${disguiseStats.exposedCount} 项轻度扣分）`,
			desc: isEn ? `${topFix.detailEn} — ${topFix.fixEn}` : `${topFix.detailZh}。说明：${topFix.fixZh}`,
		};
		p2 = isEn
			? `No hard proxy or protocol leaks were triggered; only minor regional/locale nuances exist: ${storyHl(`${tellEn} (${topFix.detailEn})`, "warn", topFix.fixEn)} — common for bilingual users, same-offset cities, or default OS settings, and unlikely to trigger strict blocks alone.`
			: `未检出硬性代理穿帮或协议泄露，仅在细节上存在轻微偏差：${storyHl(`${tellZh}（${topFix.detailZh}）`, "warn", topFix.fixZh)}——常见于双语用户、跨城同偏移时区或默认系统配置，一般不会单独触发严格风控拦截。`;
	} else {
		const isHigh = topFix.weight >= 14 || disguiseStats.score < 68;
		const tone = isHigh ? "danger" : "warn";
		const tellZh = topFix.failTitleZh || topFix.nameZh;
		const tellEn = topFix.failTitleEn || topFix.nameEn;
		headlineAlert = {
			tone,
			title: isEn
				? `Primary Tell: ${tellEn} (${disguiseStats.exposedCount} clues)`
				: `核心穿帮项：${tellZh}（共 ${disguiseStats.exposedCount} 项暴露）`,
			desc: isEn ? `${topFix.detailEn} — ${topFix.fixEn}` : `${topFix.detailZh}。建议：${topFix.fixZh}`,
		};
		p2 = isEn
			? `Most decisive exposure: ${storyHl(tellEn, tone, topFix.fixEn)} — ${storyHl(topFix.detailEn, tone, "Cross-layer mismatch visible to anti-bot scripts")}. Standard risk scripts flag this immediately on page load.`
			: `最致命的穿帮项：${storyHl(`${tellZh}（${topFix.detailZh}）`, tone, topFix.fixZh)}——无需高级探针，常规风控脚本加载页面瞬间即可据此识破伪装或锁定真实归属。`;
	}

	// 3. 软硬件与显卡设备人格侧写
	const gpuTone = report.webgl?.isVm ? "warn" : "default";
	const gpuFeelZh = report.webgl?.isVm
		? "看着像云服务器或虚拟机软渲染"
		: /RTX|RX\s*[67]\d{3}|Apple M[1-4]|Pro|Max|Ultra/i.test(report.gpuShort)
			? "看着像独显或性能主力机"
			: "看着像日常办公或家用主机";
	const gpuFeelEn = report.webgl?.isVm
		? "looks like a VM or headless software renderer"
		: /RTX|RX\s*[67]\d{3}|Apple M[1-4]|Pro|Max|Ultra/i.test(report.gpuShort)
			? "looks like a high-spec workstation or gaming rig"
			: "looks like an everyday office or home machine";

	const p3 = isEn
		? `You're browsing on ${storyHl(report.uaMeta.os, "default", "UA / userAgentData", osIconHtml, true)} with <strong>${escStory(report.uaMeta.browser)}</strong>, screen <strong>${escStory(`${screen.width}×${screen.height} · ${report.refreshHz} Hz`)}</strong>, GPU ${storyHl(report.gpuShort, gpuTone, "Cleaned WebGL renderer")}: ${storyHl(gpuFeelEn, gpuTone)}.`
		: `你面前用的是一台 ${storyHl(report.uaMeta.os, "default", "由 UA 与 Client Hints 识别", osIconHtml, true)} 设备，浏览器是 <strong>${escStory(report.uaMeta.browser)}</strong>，屏幕 <strong>${escStory(`${screen.width}×${screen.height} · ${report.refreshHz} Hz`)}</strong>，显卡识别为 ${storyHl(report.gpuShort, gpuTone, "WebGL 渲染器型号")}：${storyHl(gpuFeelZh, gpuTone)}。`;

	// 4. 网络出口、分流数、连接端实测、WebRTC 与 DNS 诊断
	const providerShort = String(report.exitProvider || report.exitAsn || "-").replace(/^AS\d+\s+/i, "");
	const splitPhraseZh =
		report.uniqueSplitIps > 1
			? `同时分流到了 ${report.uniqueSplitIps} 个不同出口`
			: "多个站看到的出口 IP 统一一致";
	const splitPhraseEn =
		report.uniqueSplitIps > 1
			? `split across ${report.uniqueSplitIps} distinct exit IPs`
			: "keeping one unified exit IP across websites";
	const connPhraseZh =
		cp.status === "proxy_suspected"
			? `可替你开这条连接的是 ${storyHl("另一台中转 / 代理机器", "danger", `边缘握手 ${cp.edgeRtt} ms vs 浏览器往返 ${cp.httpRtt} ms（剪刀差 +${cp.gapMs} ms）`, proxyIconHtml, true)}，不是你的 ${storyHl(report.uaMeta.os, "default", "本机系统（UA / Client Hints）", osIconHtml, true)}`
			: cp.status === "direct_likely"
				? `且边缘握手与浏览器往返基本贴合，像是你的 ${storyHl(report.uaMeta.os, "default", "本机系统（UA / Client Hints）", osIconHtml, true)} 直接发起的连接`
				: cp.isLocalDev
					? `当前为本地调试（本机为 ${storyHl(report.uaMeta.os, "default", "本机系统（UA / Client Hints）", osIconHtml, true)}，连接端双层握手剪刀差需在公网边缘实测）`
					: `本机声明为 ${storyHl(report.uaMeta.os, "default", "本机系统（UA / Client Hints）", osIconHtml, true)}（本次边缘握手探针暂未返回完整样本）`;
	const connPhraseEn =
		cp.status === "proxy_suspected"
			? `opened by ${storyHl("a relay / proxy machine", "danger", `Edge ${cp.edgeRtt} ms vs Browser ${cp.httpRtt} ms (gap +${cp.gapMs} ms)`, proxyIconHtml, true)} rather than your ${storyHl(report.uaMeta.os, "default", "Local OS (UA / Client Hints)", osIconHtml, true)}`
			: cp.status === "direct_likely"
				? `with matched L4/HTTP latency, consistent with a direct connection from your ${storyHl(report.uaMeta.os, "default", "Local OS (UA / Client Hints)", osIconHtml, true)}`
				: cp.isLocalDev
					? `running in local preview (${storyHl(report.uaMeta.os, "default", "Local OS (UA / Client Hints)", osIconHtml, true)}; dual-layer RTT probe requires public edge)`
					: `declaring ${storyHl(report.uaMeta.os, "default", "Local OS (UA / Client Hints)", osIconHtml, true)} (edge handshake RTT sample unavailable)`;
	const dcPhraseZh = report.isDcExit ? "走的是很容易被认出来的机房 / 云服务器段" : "走的是常规家宽 / 非机房清洁段";
	const dcPhraseEn = report.isDcExit ? "routing via a known datacenter/cloud range" : "coming from a clean non-datacenter network";
	const boundaryPending = Boolean(!report.rtcLeak && !report.dnsLeakFlag && (report.dnsPending || report.rtcPending));
	const boundaryZh = report.rtcLeak
		? "WebRTC 已经漏出了真实或局域网 IP"
		: report.dnsLeakFlag
			? "WebRTC 严实，但 DNS 解析混入了直连出口"
			: boundaryPending
				? "WebRTC 与递归 DNS 边界正在实时探测中"
				: "WebRTC 没漏真实地址，DNS 分流也算干净";
	const boundaryEn = report.rtcLeak
		? "WebRTC is leaking real or LAN IP candidates"
		: report.dnsLeakFlag
			? "WebRTC stays sealed, though DNS mixed in domestic resolvers"
			: boundaryPending
				? "WebRTC & recursive DNS checks are still running"
				: "both WebRTC and recursive DNS stay sealed";
	const boundaryTone = report.rtcLeak || report.dnsLeakFlag ? "danger" : boundaryPending ? "default" : "good";

	const p4 = isEn
		? `Traffic exits through ${storyHl(providerShort, "default", report.exitAsn)}, ${storyHl(splitPhraseEn, report.uniqueSplitIps > 1 ? "warn" : "good")}, ${connPhraseEn}, ${storyHl(dcPhraseEn, report.isDcExit ? "warn" : "good")}; meanwhile ${storyHl(boundaryEn, boundaryTone)}.`
		: `你通过 ${storyHl(providerShort, "default", report.exitAsn)} 上网，实测 ${storyHl(splitPhraseZh, report.uniqueSplitIps > 1 ? "warn" : "default", "由首页 36 站直连分流表汇总")}，${connPhraseZh}，且 ${storyHl(dcPhraseZh, report.isDcExit ? "warn" : "good")}；协议防线这边，${storyHl(boundaryZh, boundaryTone)}。`;

	// 5. 偏好、防指纹与跨浏览器硬件锚点
	const canvasPhraseZh = report.canvas?.noisy ? "开启了 Canvas 随机噪声干扰" : "没有任何 Canvas 防指纹噪声";
	const canvasPhraseEn = report.canvas?.noisy ? "randomizing Canvas pixels" : "leaving static Canvas hash unprotected";
	const crossDot = formatHashDot(report.crossHwHash);
	const sandboxTextZh = report.hasPrivacySandbox
		? "浏览器还开放了 Topics / SharedStorage 免 Cookie 广告追踪口子。"
		: `已加载 ${report.fonts?.count || 0} 款系统字体轮廓，字体习惯几乎一览无余。`;
	const sandboxTextEn = report.hasPrivacySandbox
		? "Chrome Privacy Sandbox cookie-less ad APIs are exposed too."
		: `${report.fonts?.count || 0} system fonts also add subtle uniqueness.`;

	const p5 = isEn
		? `You prefer <strong>${escStory(report.prefersDark ? "Dark mode" : "Light mode")}</strong>, <strong>${escStory(report.adBlock ? "use an AdBlocker" : "have no AdBlocker detected")}</strong>, and are ${storyHl(canvasPhraseEn, report.canvas?.noisy ? "good" : "warn")}. ${storyHl(`Switching browsers won't hide you: hardware signature ${crossDot}`, "default")} — ${escStory(sandboxTextEn)}`
		: `你偏爱 <strong>${escStory(report.prefersDark ? "深色界面" : "浅色界面")}</strong>，<strong>${escStory(report.adBlock ? "装了广告拦截扩展" : "没有检出广告拦截器")}</strong>，而且 ${storyHl(canvasPhraseZh, report.canvas?.noisy ? "good" : "warn")}。就算换个浏览器也躲不过：跨浏览器硬件编号 ${storyHl(crossDot, "default", "由屏幕、核心数、显卡与字体库算得")} 死死跟着这台电脑，${escStory(sandboxTextZh)}`;

	// 6. 档次定性与即时访问状态（+ 无法判断的免责幽默收尾）
	const hour = typeof report.localHour === "number" ? report.localHour : new Date().getHours();
	const periodZh = hour < 6 ? "凌晨" : hour < 12 ? "上午" : hour < 14 ? "中午" : hour < 19 ? "下午" : "晚上";
	const batClean = report.batteryText && report.batteryText !== "-" && report.batteryText !== "受限/不支持";
	const batPartZh = batClean ? `，设备电量 ${storyHl(report.batteryText, "default")}` : "";
	const batPartEn = batClean ? `, battery ${storyHl(report.batteryText, "default")}` : "";
	const botPartZh = report.webdriver
		? storyHl("带有 WebDriver 自动化标记（极易被反爬拦截）", "danger")
		: storyHl("未检出 WebDriver 自动化控制标记", "good");
	const botPartEn = report.webdriver
		? storyHl("carrying navigator.webdriver=true automation flag", "danger")
		: storyHl("no WebDriver automation flag detected", "good");

	const p6 = isEn
		? `Put together, tracking scripts classify this as <strong>${escStory(`${report.deviceTierEn} (${report.cores} threads · ${report.memory})`)}</strong>. You opened this page around <strong>${escStory(`${hour}:00 local time`)}</strong>${batPartEn}, with ${botPartEn}. As for age or real name: ${storyHl("sites cannot read that from technical probes alone", "muted")}.`
		: `合起来看，这就是<strong>${escStory(`一台${report.deviceTierZh}（${report.cores} 线程 · ${report.memory} 内存）`)}</strong>。你在<strong>${escStory(`当地时间${periodZh} ${hour} 点左右`)}</strong>打开了这一页${batPartZh}，浏览器运行时 ${botPartZh}。至于你的真实姓名或年龄，${storyHl("光靠这些前端探针还猜不出来", "muted")}。`;

	return {
		eyebrowText: isEn ? `${report.totalItems} checks · No permission prompt` : `${report.totalItems} 个探测项 · 不用你授权`,
		headlineAlert,
		paragraphs: [p1, p2, p3, p4, p5, p6],
	};
}

export function buildWhoamiTextReport(report, disguiseStats) {
	const cp = report.connProbe || {};
	const authStats = Array.isArray(report.checks) ? evaluateDisguiseScore(report.checks, "disguise") : disguiseStats;
	const privStats = Array.isArray(report.checks) ? evaluateDisguiseScore(report.checks, "privacy") : disguiseStats;
	const persona = inferWebsitePersonaCountry(report);
	const personaZh = COUNTRY_DEMONYM[persona.country]?.zh || persona.country || "-";
	const runnerUpZh = persona.runnerUp ? COUNTRY_DEMONYM[persona.runnerUp]?.zh || persona.runnerUp : "";
	let personaText = persona.isDifferentFromExit
		? `${personaZh} (当前挂 ${report.exitCountry} 代理)`
		: personaZh;
	if (persona.confidence === "low" && runnerUpZh) {
		personaText += ` / 把握较低，接近 ${runnerUpZh}`;
	}
	const connText =
		cp.status === "proxy_suspected"
			? `中转/代理节点代连 (非本机 ${report.uaMeta.os} | 边缘握手 ${cp.edgeRtt}ms vs 浏览器 ${cp.httpRtt}ms, 剪刀差 +${cp.gapMs}ms)`
			: cp.status === "direct_likely"
				? `疑似本机 ${report.uaMeta.os} 直连 (边缘握手 ${cp.edgeRtt}ms vs 浏览器 ${cp.httpRtt}ms)`
				: `本地预览待测 (边缘握手暂无, 浏览器 ${cp.httpRtt ?? "-"}ms)`;
	const lines = [
		"================ 叮当 × IP Test · 「你是谁」指纹体检报告 ================",
		`指纹 ID    : ${report.fingerprintId} (跨浏览器硬件: ${report.crossHwHash})`,
		`综合评级   : 真人可信度 ${authStats.grade} (${authStats.score}/100 · ${authStats.exposedCount}/${authStats.activeCount} 暴露) | 抗追踪隐私 ${privStats.grade} (${privStats.score}/100 · ${privStats.exposedCount}/${privStats.activeCount} 暴露)`,
		`环境画像   : ${report.uaMeta.os} / ${report.uaMeta.browser} | ${screen.width}x${screen.height} @${report.refreshHz}Hz`,
		`显卡 GPU   : ${report.gpuShort || cleanGpuName(report.webgl.renderer)} (${report.deviceTierZh || "-"})`,
		`语言/时区  : ${report.languages.join(", ")} | ${report.tz}`,
		`出口对照   : 推断画像=${personaText} | 出口位置=${report.exitLocationFull || report.exitCountry || "-"} (${report.exitAsn}) | 分流数=${report.uniqueSplitIps}`,
		`连接端检测 : ${connText}`,
		`Hash 摘要  : Canvas=${report.canvas.hash}${report.canvas.noisy ? "(噪声)" : ""} | WebGL=${report.webgl.hash} | Audio=${report.audio.hash}`,
		"========================================================================",
	];
	return lines.join("\n");
}
