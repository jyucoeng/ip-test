// VIEW 14：真实地址生成器（按 GuooGaii/ip-geoaddress-generator 开源流程自行实现）
// 后端 /api/real-address 直接聚合 randomuser.me + GeoIP/ipapi.co + Nominatim + mail.tm

import { escapeHtml } from "./utils.js?v=35f5453461";

const REAL_ADDRESS_STORAGE_KEY = "ip-test-real-address-history";
const RA_FIELDS = [
	{ id: "lastName", labelZh: "姓", labelEn: "Last Name", get: (d) => d.profile.lastName },
	{ id: "firstName", labelZh: "名", labelEn: "First Name", get: (d) => d.profile.firstName },
	{ id: "phone", labelZh: "电话", labelEn: "Phone", get: (d) => d.profile.phone },
	{ id: "ssn", labelZh: "证件号", labelEn: "ID Number", get: (d) => d.profile.ssn },
	{ id: "email", labelZh: "邮箱", labelEn: "Email", get: (d) => d.profile.email },
];
const RA_ADDR_FIELDS = [
	{ id: "road", labelZh: "街道", labelEn: "Street", get: (d) => d.address.road },
	{ id: "city", labelZh: "城市", labelEn: "City", get: (d) => d.address.city },
	{ id: "state", labelZh: "州/省", labelEn: "State / Province", get: (d) => d.address.state },
	{ id: "postcode", labelZh: "邮编", labelEn: "Postal Code", get: (d) => d.address.postcode },
	{ id: "country", labelZh: "国家", labelEn: "Country", get: (d) => d.address.country },
];

export function loadRealAddressHistory() {
	try {
		const raw = localStorage.getItem(REAL_ADDRESS_STORAGE_KEY);
		const list = JSON.parse(raw || "[]");
		return Array.isArray(list) ? list.slice(0, 20) : [];
	} catch (_) {
		return [];
	}
}

export function saveRealAddressHistory(list) {
	try {
		localStorage.setItem(REAL_ADDRESS_STORAGE_KEY, JSON.stringify(list));
	} catch (_) {
		// 隐私模式或空间不足时静默降级
	}
}

export function buildRealAddressText(data, isEn = false) {
	if (!data) return "";
	const lines = [
		isEn ? "Real Address Generator" : "真实地址生成器",
		isEn ? "Target" : "目标",
		`  ${data.target || "-"} (${data.coords?.source || "-"})`,
		isEn ? "Coordinates" : "坐标",
		`  ${data.coords?.lat ?? "-"}, ${data.coords?.lon ?? "-"}`,
		isEn ? "Identity" : "身份资料",
		...RA_FIELDS.map((f) => `  ${isEn ? f.labelEn : f.labelZh}: ${f.get(data) || "-"}`),
		isEn ? "Address" : "真实地址",
		...RA_ADDR_FIELDS.map((f) => `  ${isEn ? f.labelEn : f.labelZh}: ${f.get(data) || "-"}`),
	];
	if (data.warning) lines.push("", data.warning);
	return lines.join("\n");
}

export function renderRealAddressResult(data, isEn = false) {
	if (!data) {
		return `<div class="is-loading-pulse">${isEn ? "Generating..." : "生成中..."}</div>`;
	}
	if (!data.ok) {
		return `<div class="ra-error">${isEn ? "Error" : "生成失败"}：${escapeHtml(data.error || "unknown")}</div>`;
	}
	const row = (label, value, copyVal, extra = "") => `
		<div class="ra-row">
			<span class="ra-label">${escapeHtml(label)}</span>
			<span class="ra-value ${value ? "" : "is-empty"}">${escapeHtml(value || "-")}</span>
			${copyVal ? `<button type="button" class="ra-copy" data-ra-copy="${escapeHtml(copyVal)}" data-ra-label="${escapeHtml(label)}" title="${isEn ? "Copy" : "复制"}">⧉</button>` : ""}
			${extra}
		</div>`;
	const identity = RA_FIELDS.map((f) => {
		const v = f.get(data) || "";
		return row(isEn ? f.labelEn : f.labelZh, v, v);
	}).join("");
	const addr = RA_ADDR_FIELDS.map((f) => {
		const v = f.get(data) || "";
		const extra = f.id === "road" && data.address?.formatted
			? `<a class="ra-map-link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.address.formatted)}" target="_blank" rel="noopener noreferrer" title="Google Maps">🗺</a>`
			: "";
		return row(isEn ? f.labelEn : f.labelZh, v, v, extra);
	}).join("");
	const src = data.sources || {};
	return `
		<div class="ra-meta">
			<span class="ra-meta-pill">${isEn ? "Target" : "目标"} <strong class="mono">${escapeHtml(data.target || "-")}</strong></span>
			<span class="ra-meta-pill">${isEn ? "Coords" : "坐标"} <strong class="mono">${escapeHtml(String(data.coords?.lat ?? "-"))}, ${escapeHtml(String(data.coords?.lon ?? "-"))}</strong></span>
			<span class="ra-meta-pill">${escapeHtml(src.coordinates || "-")}</span>
			<span class="ra-meta-pill">${escapeHtml(src.email || "-")}</span>
		</div>
		${data.warning ? `<div class="ra-warn">${escapeHtml(data.warning)}</div>` : ""}
		<div class="ra-grid">
			<div class="ra-panel">
				<div class="ra-panel-title">${isEn ? "Identity Profile" : "身份资料"}<small>randomuser.me</small></div>
				${identity}
			</div>
			<div class="ra-panel">
				<div class="ra-panel-title">${isEn ? "Real Address" : "真实地址"}<small>nominatim</small></div>
				${addr}
			</div>
		</div>`;
}

export function renderRealAddressHistory(list, isEn = false) {
	if (!list?.length) {
		return `<div class="ra-history-empty">${isEn ? "No generated records yet" : "当前没有任何生成的信息"}</div>`;
	}
	return `<div class="ra-history-list">${list.map((item, idx) => `
		<div class="ra-history-item ${idx === 0 ? "is-latest" : ""}" data-ra-history="${idx}">
			<span class="ra-history-ip mono">${escapeHtml(item.target || "-")}</span>
			<span class="ra-history-name">${escapeHtml(item.profile?.fullName || "")}</span>
			<span class="ra-history-addr">${escapeHtml(item.address?.line || "")}</span>
			<span class="ra-history-time num">${escapeHtml(new Date(item.generatedAt || Date.now()).toLocaleString())}</span>
			<button type="button" class="ra-history-del" data-ra-del="${idx}" title="${isEn ? "Delete" : "删除"}">×</button>
		</div>`).join("")}</div>`;
}
