/**
 * 全球 12 家 CDN 命中节点检测
 * - 全部采用实测暴露 Access-Control-Expose-Headers 的可用探针
 * - 完整透传 AbortController.signal（修复原版超时无法中止 Bug）
 * - 移除作者私有域名 edge.hydrz.cn 与已失效节点
 */

import { MESSAGES, fetchWithTimeout, runWithRetries } from "./utils.js?v=3559aa316b";

export const CDN_PROVIDERS = [
	{
		id: "cloudflare",
		name: "Cloudflare",
		logo: "/cdn-logo/cloudflare.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://www.cloudflare-cn.com/cdn-cgi/trace",
				{ signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const text = await res.text();
			const colo = text.match(/colo=([^\r\n]+)/)?.[1]?.trim() || "-";
			return { node: colo, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "fastly",
		name: "Fastly",
		logo: "/cdn-logo/fastly.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://any.pops.fastly-analytics.com",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const served = res.headers.get("x-served-by") || "";
			const pop = served ? served.split("-").pop() : "-";
			return { node: pop || "-", rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "jsdelivr",
		name: "jsDelivr",
		logo: "/cdn-logo/jsdelivr.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://cdn.jsdelivr.net/npm/jquery@latest/dist/jquery.min.js",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const server = res.headers.get("server") || "";
			const cfRay = res.headers.get("cf-ray");
			if (/cloudflare/i.test(server) && cfRay) {
				return { node: `CF · ${cfRay.split("-")[1] || "-"}`, rtt: Math.round(performance.now() - start) };
			}
			const xServedBy = res.headers.get("x-served-by");
			if (xServedBy) {
				return { node: `Fastly · ${xServedBy.split("-").pop() || "-"}`, rtt: Math.round(performance.now() - start) };
			}
			if (res.headers.get("x-id")) {
				return { node: "G-Core", rtt: Math.round(performance.now() - start) };
			}
			return { node: "-", rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "medianova",
		name: "Medianova",
		logo: "/cdn-logo/medianova.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://medianova-cdnvperf.mncdn.com/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const loc = res.headers.get("x-edge-location") || "-";
			return { node: loc, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "bunnystandard",
		name: "Bunny Std",
		logo: "/cdn-logo/bunny.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://test.b-cdn.net/",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const parts = (res.headers.get("server") || "").split("-");
			const node = parts.length >= 3 ? `${parts[1]}-${parts[2]}` : parts[1] || "-";
			return { node, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "bunnyvolume",
		name: "Bunny Vol",
		logo: "/cdn-logo/bunny.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://testvideo.b-cdn.net/",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const parts = (res.headers.get("server") || "").split("-");
			const node = parts.length >= 3 ? `${parts[1]}-${parts[2]}` : parts[1] || "-";
			return { node, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "gcorelabs",
		name: "G-Core",
		logo: "/cdn-logo/gcorelabs.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://perfops.gcorelabs.com/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const id = res.headers.get("x-id")?.replace(/-edge/i, "") || "-";
			return { node: id, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "virtuozzo",
		name: "Virtuozzo",
		logo: "/cdn-logo/virtuozzo.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://perfops.r.worldssl.net/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const loc = res.headers.get("x-edge-location") || "-";
			return { node: loc, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "ovh",
		name: "OVH CDN",
		logo: "/cdn-logo/ovh.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://ovh-cdn.perfops.io/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const pop = res.headers.get("x-cdn-pop")?.toUpperCase() || "-";
			return { node: pop, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "cachefly",
		name: "CacheFly",
		logo: "/cdn-logo/cachefly.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://cdnperf.cachefly.net/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const cf1 = res.headers.get("x-cf1") || "";
			const pop = cf1 ? cf1.split(":")[4]?.split(".")[1] || "-" : "-";
			return { node: pop, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "zenlayer",
		name: "Zenlayer",
		logo: "/cdn-logo/zenlayer.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://test-perfops.ecn.zenlayer.net/500b-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const via = res.headers.get("via") || "";
			const matches = via.match(/\s[A-Z]{2}\.[\dA-Z]{2,}/g);
			const node = matches ? [...new Set(matches.map((m) => m.trim()))].join(" / ") : "-";
			return { node, rtt: Math.round(performance.now() - start) };
		},
	},
	{
		id: "melbicom",
		name: "Melbicom",
		logo: "/cdn-logo/melbicom.svg",
		fetch: async ({ signal }) => {
			const start = performance.now();
			const res = await fetchWithTimeout(
				"https://perfops.swiftycdn.net/500b-sw-bench.jpg",
				{ method: "HEAD", signal, referrerPolicy: "no-referrer", credentials: "omit" },
				3500,
			);
			const node = res.headers.get("x-swifty-node") || "-";
			return { node, rtt: Math.round(performance.now() - start) };
		},
	},
];

export async function runAllCdnChecks(onUpdate) {
	await Promise.all(
		CDN_PROVIDERS.map(async (provider) => {
			try {
				const result = await runWithRetries(
					({ signal }) => provider.fetch({ signal }),
					{ retries: 2, delayFactor: 350, timeoutPerAttempt: 3800 },
				);
				onUpdate?.(provider, { ...result, ok: true });
			} catch {
				onUpdate?.(provider, { node: MESSAGES.TIMEOUT, rtt: null, ok: false });
			}
		}),
	);
}
