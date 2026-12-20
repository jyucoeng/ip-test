/**
 * 叮当 × IP Test — Globalping 全球多节点 MTR 路由追踪与 Leaflet 路线可视化引擎
 */

import { getLang } from "./i18n.js?v=6b8915a329";
import { escapeHtml } from "./utils.js?v=6b8915a329";

export const CURATED_TRACE_PROBES = [
	{ id: "sg-1", country: "SG", city: "Singapore", labelZh: "新加坡 · 主力亚太节点", labelEn: "Singapore · APAC", location: { country: "SG" } },
	{ id: "hk-1", country: "HK", city: "Hong Kong", labelZh: "中国香港 · 跨境直连近端", labelEn: "Hong Kong", location: { country: "HK" } },
	{ id: "jp-1", country: "JP", city: "Tokyo", labelZh: "日本东京 · 东亚骨干", labelEn: "Tokyo, Japan", location: { country: "JP" } },
	{ id: "us-1", country: "US", city: "Los Angeles", labelZh: "美国西海岸 (美西)", labelEn: "US West", location: { country: "US", region: "Northern America" } },
	{ id: "de-1", country: "DE", city: "Frankfurt", labelZh: "德国法兰克福 (欧洲)", labelEn: "Frankfurt, DE", location: { country: "DE" } },
	{ id: "gb-1", country: "GB", city: "London", labelZh: "英国伦敦", labelEn: "London, UK", location: { country: "GB" } },
];

const BACKBONE_RULES = [
	{ asns: [4809], label: "电信 CN2 (AS4809)", tone: "good" },
	{ asns: [9929], label: "联通 9929 (AS9929)", tone: "good" },
	{ asns: [58807], label: "移动 CMIN2 (AS58807)", tone: "good" },
	{ asns: [4134], label: "电信 163 (AS4134)", tone: "warn" },
	{ asns: [4837], label: "联通 4837 (AS4837)", tone: "blue" },
	{ asns: [58453], label: "移动 CMI (AS58453)", tone: "blue" },
	{ asns: [13335], label: "Cloudflare (AS13335)", tone: "blue" },
	{ asns: [174], label: "Cogent Tier-1 (AS174)", tone: "neutral" },
	{ asns: [1299], label: "Arelion/Telia Tier-1 (AS1299)", tone: "neutral" },
	{ asns: [2914], label: "NTT Tier-1 (AS2914)", tone: "neutral" },
	{ asns: [3356], label: "Lumen/Level3 Tier-1 (AS3356)", tone: "neutral" },
	{ asns: [3257], label: "GTT Tier-1 (AS3257)", tone: "neutral" },
	{ asns: [6453], label: "TATA Tier-1 (AS6453)", tone: "neutral" },
	{ asns: [3491], label: "PCCW Global (AS3491)", tone: "neutral" },
];

let cachedProbes = null;

export function identifyBackboneTag(asnNum, hostname = "") {
	const num = Number(String(asnNum || "").replace(/^AS/i, ""));
	const hit = BACKBONE_RULES.find((r) => r.asns.includes(num));
	if (hit) {
		if (num === 4809 && /^59\.43\./.test(hostname)) {
			return { label: "电信 CN2 GIA/GT (59.43)", tone: "good" };
		}
		return hit;
	}
	return null;
}

export function isPrivateOrGatewayIp(ip, hostname = "") {
	if (!ip) return false;
	if (hostname === "_gateway") return true;
	return (
		/^10\./.test(ip) ||
		/^192\.168\./.test(ip) ||
		/^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
		/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) ||
		/^127\./.test(ip) ||
		/^fe80:/i.test(ip) ||
		/^fc00:/i.test(ip) ||
		/^fd/i.test(ip)
	);
}

export async function fetchGlobalpingLimits() {
	try {
		const res = await fetch("https://api.globalping.io/v1/limits", {
			signal: AbortSignal.timeout(5000),
		});
		if (!res.ok) return null;
		const json = await res.json();
		return json?.rateLimit?.measurements?.create || null;
	} catch {
		return null;
	}
}

export async function fetchGlobalpingProbes() {
	if (Array.isArray(cachedProbes) && cachedProbes.length) return cachedProbes;
	try {
		const res = await fetch("https://api.globalping.io/v1/probes", {
			signal: AbortSignal.timeout(8000),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const arr = await res.json();
		if (Array.isArray(arr)) {
			cachedProbes = arr.slice(0, 800);
			return cachedProbes;
		}
		return [];
	} catch {
		return [];
	}
}

export async function enrichHopsWithGeoJs(ips) {
	const unique = [...new Set(ips.filter((ip) => ip && !isPrivateOrGatewayIp(ip)))].slice(0, 32);
	const map = new Map();
	if (!unique.length) return map;

	try {
		const res = await fetch(`https://get.geojs.io/v1/ip/geo.json?ip=${encodeURIComponent(unique.join(","))}`, {
			signal: AbortSignal.timeout(6000),
		});
		if (!res.ok) return map;
		const arr = await res.json();
		if (Array.isArray(arr)) {
			for (const item of arr) {
				if (!item?.ip) continue;
				const lat = Number(item.latitude);
				const lon = Number(item.longitude);
				map.set(item.ip, {
					ip: item.ip,
					country: item.country || "",
					countryCode: item.country_code || "",
					city: item.city || "",
					asn: item.asn ? Number(item.asn) : null,
					org: item.organization_name || item.organization || "",
					lat: Number.isFinite(lat) ? lat : null,
					lon: Number.isFinite(lon) ? lon : null,
				});
			}
		}
	} catch {
		// 忽略 GeoJS 单次失败，保留原 hop ASN/Hostname
	}
	return map;
}

export async function runGlobalpingMtr({ target, location, protocol = "ICMP", packets = 3, onProgress }) {
	const cleanTarget = String(target || "")
		.trim()
		.replace(/^https?:\/\//i, "")
		.split("/")[0];

	if (!cleanTarget) throw new Error("请输入有效域名或 IP");

	const proto = protocol === "TCP" || protocol === "UDP" ? protocol : "ICMP";
	const body = {
		type: "mtr",
		target: cleanTarget,
		locations: [location || { country: "SG" }],
		measurementOptions: {
			protocol: proto,
			packets: Math.max(3, Math.min(8, Number(packets) || 3)),
			...(proto === "TCP" ? { port: 443 } : {}),
		},
	};

	onProgress?.("正在调度 Globalping 全球探针...");
	const createRes = await fetch("https://api.globalping.io/v1/measurements", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(8000),
	});

	if (!createRes.ok) {
		const errJson = await createRes.json().catch(() => null);
		throw new Error(errJson?.error?.message || `Globalping 创建失败 (HTTP ${createRes.status})`);
	}

	const created = await createRes.json();
	if (!created?.id) throw new Error("Globalping 未返回测量任务 ID");

	let measurement = null;
	const deadline = Date.now() + 26000;
	let pollCount = 0;

	while (Date.now() < deadline) {
		pollCount += 1;
		await new Promise((r) => setTimeout(r, pollCount === 1 ? 1500 : 1200));
		onProgress?.(`正在执行实时 MTR 路由跟踪 (第 ${pollCount} 次轮询)...`);

		const pollRes = await fetch(`https://api.globalping.io/v1/measurements/${encodeURIComponent(created.id)}`, {
			signal: AbortSignal.timeout(6000),
		});
		if (!pollRes.ok) continue;
		measurement = await pollRes.json();
		if (measurement?.status === "finished") break;
	}

	const firstResult = measurement?.results?.[0];
	if (!firstResult?.result) {
		throw new Error("路由追踪超时或所选地区当前无在线探针，请更换探针重试");
	}
	if (firstResult.result.status === "failed") {
		throw new Error(firstResult.result.rawOutput || "该探针无法解析或到达目标地址");
	}

	const rawHops = Array.isArray(firstResult.result.hops) ? firstResult.result.hops : [];
	const hopIps = rawHops.map((h) => h.resolvedAddress).filter(Boolean);
	onProgress?.("正在批量解析逐跳 ASN 与地理坐标...");
	const geoMap = await enrichHopsWithGeoJs(hopIps);

	return buildStructuredTrace(cleanTarget, firstResult.probe, rawHops, geoMap, measurement.id);
}

function haversineKm(lat1, lon1, lat2, lon2) {
	const rad = (deg) => (deg * Math.PI) / 180;
	const dLat = rad(lat2 - lat1);
	const dLon = rad(lon2 - lon1);
	const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
	return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function buildStructuredTrace(target, probe, rawHops, geoMap, measurementId) {
	let prevRtt = 0;
	const hops = rawHops.map((h, idx) => {
		const ip = h.resolvedAddress || "";
		const hostname = h.resolvedHostname || "";
		const stats = h.stats || {};
		const avg = typeof stats.avg === "number" ? Number(stats.avg.toFixed(1)) : null;
		const min = typeof stats.min === "number" ? Number(stats.min.toFixed(1)) : null;
		const loss = typeof stats.loss === "number" ? Math.round(stats.loss) : 100;
		const jitter = typeof stats.jAvg === "number" ? Number(stats.jAvg.toFixed(1)) : null;
		const isPrivate = isPrivateOrGatewayIp(ip, hostname);
		const geo = ip ? geoMap.get(ip) : null;
		const asnNum = (Array.isArray(h.asn) && h.asn[0]) || geo?.asn || null;
		const delta = avg !== null ? Number(Math.max(0, avg - prevRtt).toFixed(1)) : null;
		if (avg !== null && !isPrivate) prevRtt = avg;

		return {
			hop: idx + 1,
			ip,
			hostname,
			timeout: !ip,
			isPrivate,
			asnNum,
			org: geo?.org || (asnNum ? `AS${asnNum}` : "-"),
			backbone: identifyBackboneTag(asnNum, hostname),
			countryCode: geo?.countryCode || "",
			country: geo?.country || "",
			city: geo?.city || "",
			lat: geo?.lat ?? null,
			lon: geo?.lon ?? null,
			avg,
			min,
			loss,
			jitter,
			delta,
		};
	});

	// 自动折叠最前面连续的内网跳
	let leadingLanCount = 0;
	while (leadingLanCount < hops.length && hops[leadingLanCount].isPrivate) {
		leadingLanCount += 1;
	}

	// 提取线路特色标签
	const routeBadges = [];
	const seenLabels = new Set();
	for (const h of hops) {
		if (h.backbone && !seenLabels.has(h.backbone.label)) {
			seenLabels.add(h.backbone.label);
			routeBadges.push(h.backbone);
		}
	}

	// 按连续 ASN 分组，同时标注跨国跳点几何距离
	const groups = [];
	let prevGeoHop = probe?.latitude && probe?.longitude ? { lat: probe.latitude, lon: probe.longitude, city: probe.city, country: probe.country } : null;

	for (let i = leadingLanCount; i < hops.length; i += 1) {
		const h = hops[i];
		const key = h.timeout ? "TIMEOUT" : String(h.asnNum || h.org || "UNKNOWN");
		let geoHint = "";
		if (prevGeoHop && h.lat !== null && h.lon !== null) {
			const dist = haversineKm(prevGeoHop.lat, prevGeoHop.lon, h.lat, h.lon);
			if (dist >= 400) {
				const minFiberRtt = Math.max(2, Math.round((dist * 2) / 200));
				geoHint = `${prevGeoHop.city || prevGeoHop.country || "上一节点"} → ${h.city || h.countryCode} 直线 ${dist} km（理论光纤往返 ≥ ${minFiberRtt} ms）`;
			}
			prevGeoHop = h;
		} else if (h.lat !== null && h.lon !== null) {
			prevGeoHop = h;
		}
		h.geoHint = geoHint;

		const lastGroup = groups[groups.length - 1];
		if (lastGroup && lastGroup.key === key) {
			lastGroup.items.push(h);
			if (typeof h.delta === "number") lastGroup.maxDelta = Math.max(lastGroup.maxDelta, h.delta);
			if (typeof h.avg === "number") lastGroup.endAvg = h.avg;
		} else {
			groups.push({
				key,
				asnNum: h.asnNum,
				org: h.timeout ? "中间节点不回应 ICMP/探测包 (*)" : h.org,
				backbone: h.backbone,
				city: h.city || h.countryCode || "",
				countryCode: h.countryCode || "",
				items: [h],
				maxDelta: typeof h.delta === "number" ? h.delta : 0,
				endAvg: h.avg,
			});
		}
	}

	const finalValidHop = [...hops].reverse().find((h) => !h.timeout && typeof h.avg === "number");
	return {
		measurementId,
		target,
		probe: {
			country: probe?.country || "-",
			city: probe?.city || "-",
			asn: probe?.asn ? `AS${probe.asn}` : "-",
			network: probe?.network || "-",
			lat: typeof probe?.latitude === "number" ? probe.latitude : null,
			lon: typeof probe?.longitude === "number" ? probe.longitude : null,
		},
		hops,
		leadingLanHops: hops.slice(0, leadingLanCount),
		groups,
		routeBadges,
		summary: {
			hopCount: hops.length,
			finalRtt: finalValidHop?.avg ?? null,
			finalLoss: finalValidHop?.loss ?? 0,
			finalJitter: finalValidHop?.jitter ?? null,
			finalIp: finalValidHop?.ip || target,
		},
	};
}

let traceMapInstance = null;
let traceTileLayer = null;

export function syncTraceMapTheme() {
	if (traceMapInstance) {
		traceMapInstance.invalidateSize?.();
	}
}

export function mountTraceLeafletMap(containerId, traceData) {
	const el = document.getElementById(containerId);
	if (!el || !window.L) return null;

	if (traceMapInstance) {
		traceMapInstance.remove();
		traceMapInstance = null;
		traceTileLayer = null;
	}

	const L = window.L;
	const points = [];
	if (typeof traceData?.probe?.lat === "number" && typeof traceData?.probe?.lon === "number") {
		points.push({
			lat: traceData.probe.lat,
			lon: traceData.probe.lon,
			title: `起点探针 · ${traceData.probe.city} (${traceData.probe.country})`,
			sub: `${traceData.probe.asn} · ${traceData.probe.network}`,
			kind: "probe",
			delta: 0,
			avg: 0,
		});
	}

	for (const h of traceData?.hops || []) {
		if (typeof h.lat === "number" && typeof h.lon === "number" && !h.isPrivate) {
			const last = points[points.length - 1];
			if (last && Math.abs(last.lat - h.lat) < 0.05 && Math.abs(last.lon - h.lon) < 0.05) {
				last.extraHops = (last.extraHops || 0) + 1;
				last.avg = h.avg ?? last.avg;
				continue;
			}
			points.push({
				lat: h.lat,
				lon: h.lon,
				title: `#${h.hop} ${h.city || h.countryCode || "-"} (${h.ip})`,
				sub: `${h.org} · 延迟 ${h.avg ?? "-"} ms`,
				kind: "hop",
				delta: h.delta ?? 0,
				avg: h.avg,
				gapBefore: Boolean(h.timeout),
			});
		}
	}

	const center = points.length ? [points[0].lat, points[0].lon] : [20, 105];
	const map = L.map(el, {
		center,
		zoom: points.length ? 3 : 2,
		zoomControl: true,
		scrollWheelZoom: true,
		wheelPxPerZoomLevel: 90,
		attributionControl: true,
	});
	traceMapInstance = map;

	const tile = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
		attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
		maxZoom: 18,
	});
	let errCnt = 0;
	let fallbackUsed = false;
	tile.on("tileerror", () => {
		errCnt += 1;
		if (!fallbackUsed && errCnt >= 4) {
			fallbackUsed = true;
			map.removeLayer(tile);
			const arc = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
				attribution: "&copy; Esri / OSM",
				maxZoom: 18,
			});
			arc.addTo(map);
			traceTileLayer = arc;
		}
	});
	tile.addTo(map);
	traceTileLayer = tile;

	const bounds = [];
	for (let i = 0; i < points.length; i += 1) {
		const pt = points[i];
		bounds.push([pt.lat, pt.lon]);

		if (i > 0) {
			const prev = points[i - 1];
			const delta = typeof pt.delta === "number" ? pt.delta : 0;
			const color = delta > 80 ? "#dc2626" : delta > 40 ? "#ea580c" : delta > 15 ? "#ca8a04" : "#22c55e";
			L.polyline(
				[
					[prev.lat, prev.lon],
					[pt.lat, pt.lon],
				],
				{
					color,
					weight: 3,
					opacity: 0.85,
					dashArray: pt.extraHops ? null : undefined,
				},
			).addTo(map);
		}

		const isStart = pt.kind === "probe";
		const isEnd = i === points.length - 1 && !isStart;
		const marker = L.circleMarker([pt.lat, pt.lon], {
			radius: isStart || isEnd ? 7.5 : 5.5,
			color: "#ffffff",
			weight: 2,
			fillColor: isStart ? "#3b74a8" : isEnd ? "#c96442" : "#65a30d",
			fillOpacity: 0.95,
		}).addTo(map);
		marker.bindPopup(`<strong>${escapeHtml(pt.title)}</strong><br/><span>${escapeHtml(pt.sub)}</span>`);
	}

	if (bounds.length >= 2) {
		map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 6 });
	}
	setTimeout(() => map.invalidateSize(), 60);
	return {
		map,
		fitAll: () => {
			if (bounds.length >= 2) map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 6 });
			else if (bounds.length === 1) map.setView(bounds[0], 4);
		},
	};
}

export function buildTraceTextReport(traceData) {
	if (!traceData) return "";
	const isEn = getLang() === "en";
	const lines = [
		`================ 叮当 × IP Test · Globalping MTR 路由追踪 ================`,
		`发起探针 : ${traceData.probe.city} (${traceData.probe.country}) · ${traceData.probe.asn} (${traceData.probe.network})`,
		`追踪目标 : ${traceData.target} | 最终 IP: ${traceData.summary.finalIp}`,
		`汇总指标 : ${traceData.summary.hopCount} 跳 | 终跳延迟 ${traceData.summary.finalRtt ?? "-"} ms | 丢包 ${traceData.summary.finalLoss}%`,
		...(traceData.routeBadges?.length ? [`识别线路 : ${traceData.routeBadges.map((b) => b.label).join(" / ")}`] : []),
		`-------------------------------------------------------------------------`,
		...traceData.hops.map((h) => {
			if (h.timeout) return `#${String(h.hop).padStart(2, " ")}  *  请求超时 (Loss 100%)`;
			const tag = h.backbone ? ` [${h.backbone.label}]` : "";
			const loc = [h.countryCode, h.city].filter(Boolean).join(" ");
			return `#${String(h.hop).padStart(2, " ")}  ${h.ip.padEnd(16, " ")}  ${(h.avg !== null ? `${h.avg}ms` : "-").padStart(8, " ")}  Loss:${h.loss}%  ${h.asnNum ? `AS${h.asnNum}` : "-"}  ${loc}${tag}${isEn ? "" : ""}`;
		}),
		`=========================================================================`,
	];
	return lines.join("\n");
}
