/**
 * 递归 DNS 出口分析引擎
 * 修复原版缺少 MESSAGES 导入导致的 ReferenceError 崩溃 Bug，
 * 聚合国内（阿里云）与海外（IP-API / Fastly / Surfshark）四路 DNS 出口。
 */

import {
	MESSAGES,
	fetchWithTimeout,
	formatCountryCode,
	jsonpRequest,
	randomString,
	sleep,
} from "./utils.js?v=c11a58ac75";

const DNS_SERVICES = [
	{
		id: "aliyun",
		provider: "阿里云 DNS",
		isDomestic: true,
		fetch: async ({ signal }) => {
			const ts = Date.now();
			const rand = randomString(11);
			const data = await jsonpRequest({
				urlForCallback: (cb) =>
					`https://${ts}-${rand}.dns-detect.alicdn.com/api/detect/DescribeDNSLookup?cb=${cb}`,
				timeout: 4500,
				signal,
			});
			const c = data?.content || {};
			if (!c.ldns) return null;
			return {
				ip: c.ldns,
				provider: "阿里云 DNS",
				isp: c.ldnsOperator || c.ipOperator || "国内递归解析",
				location: c.ldnsRegion || "国内线路",
				isDomestic: true,
			};
		},
	},
	{
		id: "ipapi",
		provider: "IP-API EDNS",
		isDomestic: false,
		fetch: async ({ signal }) => {
			// edns.ip-api.com 仅接受纯 32 位小写字母数字子域名，带连字符会返回 404
			const token = randomString(32);
			const res = await fetchWithTimeout(
				`https://${token}.edns.ip-api.com/json`,
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const dns = json?.dns;
			if (!dns?.ip) return null;
			const parts = String(dns.geo || "").split(" - ");
			return {
				ip: dns.ip,
				provider: "IP-API",
				location: parts[0]?.trim() || MESSAGES.UNKNOWN_LOCATION,
				isp: parts[1]?.trim() || MESSAGES.UNKNOWN_ISP,
				isDomestic: false,
			};
		},
	},
	{
		id: "fastly",
		provider: "Fastly",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const ts = Date.now();
			const rand = randomString(11);
			const res = await fetchWithTimeout(
				`https://${ts}-${rand}.u.fastly-analytics.com/debug_resolver`,
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const info = json?.dns_resolver_info;
			const ip = info?.ip;
			if (!ip || (!ip.includes(".") && !ip.includes(":"))) return null;
			const countryCode = info.cc && info.cc !== "NOT FOUND" ? String(info.cc).toUpperCase() : "";
			return {
				ip,
				provider: "Fastly",
				isp: info.as_name && info.as_name !== "None" ? info.as_name : MESSAGES.UNKNOWN_ISP,
				countryCode,
				location: countryCode ? formatCountryCode(countryCode) : MESSAGES.UNKNOWN_LOCATION,
				isDomestic: false,
			};
		},
	},
	{
		id: "surfshark",
		provider: "Surfshark",
		isDomestic: false,
		fetch: async ({ signal }) => {
			const rand = randomString(12);
			const res = await fetchWithTimeout(
				`https://${rand}.ipv4.surfsharkdns.com/`,
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				4500,
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const list = [];
			for (const [ip, info] of Object.entries(json || {})) {
				list.push({
					ip,
					provider: "Surfshark",
					isp: info?.ISP || MESSAGES.UNKNOWN_ISP,
					countryCode: info?.CountryCode ? String(info.CountryCode).toUpperCase() : "",
					location: [info?.Country, info?.City].filter(Boolean).join(" · ") || MESSAGES.UNKNOWN_LOCATION,
					isDomestic: false,
				});
			}
			return list;
		},
	},
];

export async function runDnsChecks(onListChange) {
	const collected = new Map();

	const emit = () => {
		onListChange?.(Array.from(collected.values()));
	};

	await Promise.all(
		DNS_SERVICES.map(async (service) => {
			// 国内探针仅测 1 轮避免连续请求触发 429 限流；海外探针测 2 轮以捕捉多出口 DNS 分流/泄露
			const rounds = service.isDomestic ? 1 : 2;
			for (let round = 0; round < rounds; round += 1) {
				try {
					const controller = new AbortController();
					const timer = setTimeout(() => controller.abort(), 4500);
					const res = await service.fetch({ signal: controller.signal });
					clearTimeout(timer);

					if (res) {
						const items = Array.isArray(res) ? res : [res];
						let changed = false;
						for (const item of items) {
							if (item?.ip && !collected.has(item.ip)) {
								collected.set(item.ip, item);
								changed = true;
							}
						}
						if (changed) emit();
					}
				} catch {
					// 单次探测失败不影响其他服务
				}
				if (round === 0 && rounds > 1) await sleep(350);
			}
		}),
	);

	emit();
	return Array.from(collected.values());
}
