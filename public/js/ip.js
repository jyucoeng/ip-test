/**
 * 多路出口 IP 分流探测引擎（增强版）
 * - 同源 Cloudflare 边缘主出口 (/api/me，本地开发自动智能补充公网预览)
 * - 透传地区国家代码 (countryCode) 与网络类型属性 (ipType: residential / business / hosting)
 * - 国内直连分流组（IPIP.NET / 腾讯新闻 / 腾讯云 EdgeOne / Cloudflare 中国）
 * - 海外代理与双栈组（Cloudflare Trace / IP.SB v4 & v6 / Ident.me v4 & v6 / IPInfo.io）
 */

import { inferCountryCode } from "./i18n.js?v=78d0fcc219";
import {
	MESSAGES,
	fetchWithTimeout,
	formatCountryCode,
	jsonpRequest,
	maskIpAddress,
	maskLocation,
	runWithRetries,
} from "./utils.js?v=78d0fcc219";

function parseCfTrace(text) {
	const map = {};
	for (const line of String(text || "").split("\n")) {
		const idx = line.indexOf("=");
		if (idx > 0) {
			map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
		}
	}
	return map;
}

function normalizeIpType(rawType) {
	const s = String(rawType || "").trim().toLowerCase();
	if (s === "residential" || s === "isp") return "residential";
	if (s === "business" || s === "commercial") return "business";
	if (s === "hosting" || s === "datacenter") return "hosting";
	if (s === "mobile" || s === "cellular") return "mobile";
	return "";
}

export const IP_SOURCES = [
	// —— 国内直连分流 ——
	{
		id: "ipip",
		group: "domestic",
		name: "IPIP.NET",
		tag: "国内 IPv4",
		tagEn: "CN IPv4",
		isDomestic: true,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://myip.ipip.net/json",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const ip = json?.data?.ip || "-";
			const loc = Array.isArray(json?.data?.location)
				? json.data.location.filter(Boolean).join(" ")
				: "-";
			return {
				ip,
				location: loc || "-",
				countryCode: inferCountryCode("", loc),
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "tencent",
		group: "domestic",
		name: "腾讯新闻",
		tag: "国内直连",
		tagEn: "CN Direct",
		isDomestic: true,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const data = await jsonpRequest({
				urlForCallback: (cb) => `https://r.inews.qq.com/api/ip2city?otype=jsonp&callback=${cb}`,
				timeout: 4500,
				signal,
			});
			const ip = data?.ip || "-";
			const loc = [data?.country, data?.province, data?.city].filter(Boolean).join(" ") || "-";
			return {
				ip,
				location: loc,
				countryCode: inferCountryCode("", loc),
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "edgeone",
		group: "domestic",
		name: "腾讯云 EdgeOne",
		tag: "国内边缘",
		tagEn: "CN Edge",
		isDomestic: true,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://functions-geolocation.edgeone.run/geo",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const eo = json?.eo || {};
			const geo = eo.geo || {};
			const ip = eo.clientIp || "-";
			const parts = [geo.countryName, geo.regionName, geo.cityName, geo.cisp].filter(
				(v) => v && v !== "Unknown",
			);
			const asn = geo.asn ? `AS${geo.asn}` : "";
			const loc = parts.join(" ") || "-";
			return {
				ip,
				location: loc,
				countryCode: inferCountryCode(geo.countryCodeAlpha2, loc),
				extra: asn,
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "cf-cn",
		group: "domestic",
		name: "Cloudflare 中国",
		tag: "国内 CF 边缘",
		tagEn: "CN CF Edge",
		isDomestic: true,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://www.cloudflare-cn.com/cdn-cgi/trace",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const parsed = parseCfTrace(await res.text());
			return {
				ip: parsed.ip || "-",
				location: formatCountryCode(parsed.loc) || "-",
				countryCode: inferCountryCode(parsed.loc),
				extra: parsed.colo ? `Colo: ${parsed.colo}` : "",
				colo: parsed.colo || "",
				rtt: Math.round(performance.now() - start),
			};
		},
	},

	// —— 海外代理与双栈分流 ——
	{
		id: "cf-trace",
		group: "overseas",
		name: "Cloudflare",
		tag: "CF 边缘",
		tagEn: "CF Edge",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://1.0.0.1/cdn-cgi/trace",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const parsed = parseCfTrace(await res.text());
			return {
				ip: parsed.ip || "-",
				location: formatCountryCode(parsed.loc) || "-",
				countryCode: inferCountryCode(parsed.loc),
				extra: parsed.colo ? `Colo: ${parsed.colo}` : "",
				colo: parsed.colo || "",
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "ipsb-v4",
		group: "overseas",
		name: "IP.SB",
		tag: "海外 IPv4",
		tagEn: "Global IPv4",
		stack: "v4",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://api-ipv4.ip.sb/geoip",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const d = await res.json();
			const loc = [d.country, d.region, d.city].filter(Boolean).join(" · ") || "-";
			const asn = d.asn
				? `AS${d.asn}${d.asn_organization ? ` ${d.asn_organization}` : ""}`
				: d.isp || "";
			return {
				ip: d.ip || "-",
				location: loc,
				countryCode: inferCountryCode(d.country_code, loc),
				extra: asn,
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "ipsb-v6",
		group: "overseas",
		name: "IP.SB",
		tag: "海外 IPv6",
		tagEn: "Global IPv6",
		stack: "v6",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://api-ipv6.ip.sb/geoip",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4000,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const d = await res.json();
			const loc = [d.country, d.region, d.city].filter(Boolean).join(" · ") || "-";
			const asn = d.asn
				? `AS${d.asn}${d.asn_organization ? ` ${d.asn_organization}` : ""}`
				: d.isp || "";
			return {
				ip: d.ip || "-",
				location: loc,
				countryCode: inferCountryCode(d.country_code, loc),
				extra: asn,
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "ident-v4",
		group: "overseas",
		name: "Ident.me",
		tag: "纯 IPv4",
		tagEn: "Pure IPv4",
		stack: "v4",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://4.ident.me/json",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const d = await res.json();
			const loc = [d.country, d.city].filter(Boolean).join(" · ") || formatCountryCode(d.cc) || "-";
			const asn = d.asn ? `AS${d.asn} ${d.aso || ""}`.trim() : d.aso || "";
			return {
				ip: d.ip || "-",
				location: loc,
				countryCode: inferCountryCode(d.cc, loc),
				extra: asn,
				ipType: normalizeIpType(d.type),
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "ident-v6",
		group: "overseas",
		name: "Ident.me",
		tag: "纯 IPv6",
		tagEn: "Pure IPv6",
		stack: "v6",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://6.ident.me/json",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4000,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const d = await res.json();
			const loc = [d.country, d.city].filter(Boolean).join(" · ") || formatCountryCode(d.cc) || "-";
			const asn = d.asn ? `AS${d.asn} ${d.aso || ""}`.trim() : d.aso || "";
			return {
				ip: d.ip || "-",
				location: loc,
				countryCode: inferCountryCode(d.cc, loc),
				extra: asn,
				ipType: normalizeIpType(d.type),
				rtt: Math.round(performance.now() - start),
			};
		},
	},
	{
		id: "ipinfo",
		group: "overseas",
		name: "IPInfo.io",
		tag: "海外对照",
		tagEn: "Global Ref",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://ipinfo.io/json",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const d = await res.json();
			const loc = [formatCountryCode(d.country), d.region, d.city].filter(Boolean).join(" · ") || "-";
			return {
				ip: d.ip || "-",
				location: loc,
				countryCode: inferCountryCode(d.country, loc),
				extra: d.org || "",
				rtt: Math.round(performance.now() - start),
			};
		},
	},
];

export async function fetchEdgeProfile() {
	const start = performance.now();
	try {
		const res = await fetchWithTimeout("/api/me", { cache: "no-store" }, 4000);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const profile = await res.json();
		profile.rtt = Math.round(performance.now() - start);
		profile.countryCode = inferCountryCode(profile.country, profile.location);

		if (profile.isLocalDev) {
			try {
				const [traceRes, sbRes] = await Promise.allSettled([
					fetchWithTimeout("https://1.0.0.1/cdn-cgi/trace", { referrerPolicy: "no-referrer" }, 3500).then((r) =>
						r.text(),
					),
					fetchWithTimeout("https://api-ipv4.ip.sb/geoip", { referrerPolicy: "no-referrer" }, 3500).then((r) =>
						r.json(),
					),
				]);
				const trace = traceRes.status === "fulfilled" ? parseCfTrace(traceRes.value) : {};
				const sb = sbRes.status === "fulfilled" ? sbRes.value : {};
				const ip = sb.ip || trace.ip || profile.ip;
				const asn = sb.asn ? `AS${sb.asn} ${sb.asn_organization || sb.isp || ""}`.trim() : profile.asn;
				const loc =
					[sb.country, sb.region, sb.city].filter(Boolean).join(" · ") ||
					formatCountryCode(trace.loc) ||
					"本地预览";
				return {
					...profile,
					ip,
					version: ip.includes(":") ? "IPv6" : "IPv4",
					location: loc,
					countryCode: inferCountryCode(sb.country_code || trace.loc, loc),
					asn,
					colo: trace.colo || profile.colo,
					httpProtocol: trace.http || profile.httpProtocol,
					tlsVersion: trace.tls || profile.tlsVersion,
					isLocalPreviewFallback: true,
				};
			} catch {
				return profile;
			}
		}

		return profile;
	} catch {
		return {
			ip: MESSAGES.ERROR,
			version: "-",
			location: "-",
			countryCode: "",
			asn: "-",
			colo: "-",
			httpProtocol: "-",
			tlsVersion: "-",
			rtt: null,
			failed: true,
		};
	}
}

export async function runAllIpChecks(onEdgeUpdate, onRowUpdate, onSummaryUpdate) {
	const resultsMap = new Map();

	const computeSummary = () => {
		const domesticItem =
			resultsMap.get("ipip") || resultsMap.get("tencent") || resultsMap.get("edgeone") || null;
		const overseasV4Item =
			resultsMap.get("ipsb-v4") || resultsMap.get("ident-v4") || resultsMap.get("ipinfo") || null;
		const overseasV6Item = resultsMap.get("ipsb-v6") || resultsMap.get("ident-v6") || null;
		const domesticV6Item = resultsMap.get("mir6")?.ip?.includes(":") ? resultsMap.get("mir6") : null;

		const domesticIp = domesticItem?.ip || "";
		const overseasV4 = overseasV4Item?.ip || "";
		const overseasV6 = overseasV6Item?.ip || "";
		const domesticV6 = domesticV6Item?.ip || "";
		const overseasIpType = resultsMap.get("ident-v4")?.ipType || resultsMap.get("ident-v6")?.ipType || "";

		let routingMode = "detecting";
		if (domesticIp && overseasV4) {
			if (domesticIp !== overseasV4) {
				routingMode = "split";
			} else {
				const domesticLoc =
					resultsMap.get("ipip")?.location || resultsMap.get("tencent")?.location || "";
				if (/中国|北京|上海|广东|浙江|江苏|四川|湖北|福建|山东|联通|电信|移动/.test(domesticLoc)) {
					routingMode = "direct";
				} else {
					routingMode = "global";
				}
			}
		}

		onSummaryUpdate?.({
			domesticIp,
			domesticGeo: domesticItem?.location || "",
			domesticCode: domesticItem?.countryCode || "",
			overseasV4,
			overseasV4Geo: overseasV4Item?.location || "",
			overseasV4Code: overseasV4Item?.countryCode || "",
			overseasV4Extra: overseasV4Item?.extra || "",
			overseasV6,
			overseasV6Geo: overseasV6Item?.location || "",
			overseasV6Code: overseasV6Item?.countryCode || "",
			domesticV6,
			domesticV6Geo: domesticV6Item?.location || "",
			domesticV6Code: domesticV6Item?.countryCode || "",
			overseasIpType,
			routingMode,
		});
	};

	const edgePromise = fetchEdgeProfile().then((profile) => {
		onEdgeUpdate?.(profile);
	});

	const sourcePromises = IP_SOURCES.map(async (source) => {
		try {
			const retries = source.stack === "v6" ? 1 : 2;
			const data = await runWithRetries(({ signal }) => source.fetch({ signal }), {
				retries,
				timeoutPerAttempt: source.stack === "v6" ? 3800 : 4800,
			});
			resultsMap.set(source.id, { ...data, ok: true });
			onRowUpdate?.(source, { ...data, ok: true });
		} catch {
			const fallbackMsg = source.stack === "v6" ? MESSAGES.NOT_SUPPORTED : MESSAGES.ERROR;
			const failData = {
				ip: fallbackMsg,
				location: "-",
				countryCode: "",
				extra: "",
				ok: false,
				isUnsupported: source.stack === "v6",
			};
			onRowUpdate?.(source, failData);
		}
		computeSummary();
	});

	await Promise.all([edgePromise, ...sourcePromises]);
	computeSummary();
}

export function formatWithPrivacy({ ip, location, isDomestic = false }, privacy) {
	const displayIp = privacy.hideIp ? maskIpAddress(ip) : ip;
	const shouldHideGeo = privacy.hideAllGeo || (privacy.hideDomesticGeo && isDomestic);
	const displayLocation = shouldHideGeo ? maskLocation(location, isDomestic) : location;
	return { displayIp, displayLocation };
}
