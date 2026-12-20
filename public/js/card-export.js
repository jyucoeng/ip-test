/**
 * 高清「IP 纯净度体检卡片图」Canvas 2x 导出器 (1920×1536)
 * 保持无大 Logo 极简 Bento 排版与底部小字域名水印；
 * 默认开启隐私打码（IPv4 仅显前两段、IPv6 仅显前三段，分配网段同步打码），
 * 并展示多库 IP 类型矩阵（使用类型/公司类型）、多库客观风险评分与纯净因子统计、多源地理定位交叉对比。
 */

import { getLang, t } from "./i18n.js?v=869e2d59a8";
import { formatNodeLocation, formatNodeProvider } from "./node-locale.js?v=869e2d59a8";
import { getPurityScoreStyle } from "./utils.js?v=869e2d59a8";

function expandIpv6Groups(ip) {
	const clean = String(ip || "").split("%")[0].trim();
	if (!clean.includes(":")) return null;
	const halves = clean.split("::");
	if (halves.length > 2) return null;
	const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
	const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
	const missing = Math.max(0, 8 - left.length - right.length);
	const full = [...left, ...Array(missing).fill("0"), ...right];
	return full.length >= 3 ? full : null;
}

/**
 * 卡片专用 IP 分段打码：
 * - IPv4 保留前两段：217.116.170.167 -> 217.116.*.*
 * - IPv6 保留前三段：2a14:7dc0:102::a4a1 -> 2a14:7dc0:102:*:*
 */
export function maskIpForCard(rawIp, maskEnabled = true) {
	const ip = String(rawIp || "").trim();
	if (!ip || ip === "-" || !maskEnabled) return ip || "-";
	if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
		const parts = ip.split(".");
		return `${parts[0]}.${parts[1]}.*.*`;
	}
	if (ip.includes(":")) {
		const groups = expandIpv6Groups(ip);
		if (groups) {
			return `${groups[0]}:${groups[1]}:${groups[2]}:*:*`;
		}
		const parts = ip.split(":").filter(Boolean);
		return parts.length >= 3 ? `${parts.slice(0, 3).join(":")}:*:*` : `${parts[0] || "*"}:*:*`;
	}
	return ip;
}

/**
 * 同步打码网段 CIDR（如 217.116.170.0/23 -> 217.116.x.x/23）
 */
export function maskRangeForCard(rawRange, maskEnabled = true) {
	const raw = String(rawRange || "").trim();
	if (!raw || raw === "-" || !maskEnabled) return raw || "-";
	const [ipPart, maskLen] = raw.split("/");
	const maskedIp = maskIpForCard(ipPart, true);
	return maskLen ? `${maskedIp}/${maskLen}` : maskedIp;
}

function getThemePalette() {
	return {
		bg: "#f4f4f5",
		card: "#ffffff",
		cardSoft: "#fafafa",
		line: "#e2e0d8",
		text: "#1f1f1b",
		textSoft: "#57554d",
		textFaint: "#7d7b72",
		accent: "#c96442",
		oliveBg: "#f2f6eb",
		oliveLine: "#d2e2ba",
		oliveInk: "#3f5b1a",
		blueBg: "#eff5fb",
		blueLine: "#c8dcef",
		blueInk: "#244f76",
		terraBg: "#fdf3ee",
		terraLine: "#f0d3c6",
		terraInk: "#933e20",
		goodBg: "#dcfce7",
		goodLine: "#86efac",
		goodInk: "#15803d",
		warnBg: "#fef3c7",
		warnLine: "#fcd34d",
		warnInk: "#b45309",
		badBg: "#fee2e2",
		badLine: "#fca5a5",
		badInk: "#b91c1c",
		cyanBg: "#cffafe",
		cyanLine: "#67e8f9",
		cyanInk: "#0e7490",
		bizBg: "#dbeafe",
		bizLine: "#93c5fd",
		bizInk: "#1d4ed8",
	};
}

function drawRoundedRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
	const s = String(text || "-");
	if (ctx.measureText(s).width <= maxWidth) return s;
	let out = s;
	while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
		out = out.slice(0, -1);
	}
	return `${out}…`;
}

function drawPill(ctx, x, y, text, { bg, line, ink, font, height = 24, padX = 10, maxW = 200 }) {
	ctx.font = font;
	const label = fitText(ctx, text, maxW - padX * 2);
	const w = Math.min(maxW, Math.ceil(ctx.measureText(label).width + padX * 2));
	drawRoundedRect(ctx, x, y, w, height, height / 2);
	ctx.fillStyle = bg;
	ctx.fill();
	ctx.strokeStyle = line;
	ctx.lineWidth = 1;
	ctx.stroke();
	ctx.fillStyle = ink;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(label, x + w / 2, y + height / 2 + 0.5);
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	return w;
}

function getTypeStyleAndText(typeKey, pal, isEn) {
	const map = {
		residential: { text: isEn ? "Res" : "家宽", bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk },
		business: { text: isEn ? "Biz" : "商宽", bg: pal.bizBg, line: pal.bizLine, ink: pal.bizInk },
		hosting: { text: isEn ? "DC" : "机房", bg: pal.badBg, line: pal.badLine, ink: pal.badInk },
		mobile: { text: isEn ? "Mob" : "移动", bg: pal.cyanBg, line: pal.cyanLine, ink: pal.cyanInk },
		education: { text: isEn ? "Edu" : "教育", bg: pal.blueBg, line: pal.blueLine, ink: pal.blueInk },
		unknown: { text: isEn ? "-" : "无", bg: pal.card, line: pal.line, ink: pal.textFaint },
	};
	return map[typeKey] || map.unknown;
}

/**
 * 渲染同系极简 Bento 风格 IPQuality/NQ 卡片并返回 PNG dataURL (1920×1536)
 */
export function renderDiagnosticCardDataUrl({ state, maskIp = true, intelData = null, blockCheck = null }) {
	const W = 960;
	const H = 768;
	const scale = 2;
	const canvas = document.createElement("canvas");
	canvas.width = W * scale;
	canvas.height = H * scale;
	const ctx = canvas.getContext("2d");
	ctx.scale(scale, scale);

	const pal = getThemePalette();
	const isEn = getLang() === "en";
	const fontUi = '"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
	const fontMono = 'Consolas,"SFMono-Regular",Menlo,monospace';

	const data =
		intelData ||
		state.ipIntelLastData?.data ||
		state.homeIntelCache?.get(state.summary.overseasV4) ||
		state.homeIntelCache?.get(state.edgeProfile?.ip) ||
		state.homeIntelCache?.get(state.summary.domesticIp) ||
		null;

	// 外衬背景与白底圆角主卡 + 顶部 5px 主题细装饰条（无大 Logo）
	ctx.fillStyle = pal.bg;
	ctx.fillRect(0, 0, W, H);

	const pad = 24;
	const cardW = W - pad * 2;
	const cardH = H - pad * 2;
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.5;
	ctx.stroke();

	ctx.save();
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.clip();
	ctx.fillStyle = pal.accent;
	ctx.fillRect(pad, pad, cardW, 5);
	ctx.restore();

	const innerX = pad + 26;
	const innerW = cardW - 52;

	if (!data) {
		ctx.fillStyle = pal.textFaint;
		ctx.font = `600 16px ${fontUi}`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(isEn ? "Waiting for IP Purity scan..." : "正在等待 IP 纯净度检测结果返回...", W / 2, H / 2);
		ctx.textAlign = "left";
		ctx.textBaseline = "alphabetic";
		return canvas.toDataURL("image/png");
	}

	const orig = data.origin || {};
	const nq = data.nq || {};
	const blSum = nq.blacklistSummary || {
		listedCount: data.dnsbl?.listedCount || 0,
		mailCount: data.dnsbl?.mailCount || 0,
		total: data.dnsbl?.total || 16,
	};
	const scoreStyle = getPurityScoreStyle(data.score, isEn);
	const riskVal = Math.max(0, Math.min(100, Math.round(nq.riskScore ?? 100 - data.score)));
	const riskStyle = getPurityScoreStyle(100 - riskVal, isEn);
	const displayIp = maskIpForCard(data.ip, maskIp);
	const displayRange = maskRangeForCard(orig.ipRange || data.bgp?.prefix || "-", maskIp);
	const useCc = orig.usageCountry || data.countryCode || "-";
	const regCc = orig.registeredCountry || "-";

	// 极简抬头区：左侧主检 IP（+ 可选的墙检测徽章）+ 轻量属性摘要，右侧圆角状态胶囊
	const headerY = pad + 24;
	const bc = blockCheck && blockCheck.verdict ? blockCheck : null;
	let bcPill = null;
	if (bc) {
		const v = bc.verdict;
		const style =
			v === "blocked"
				? { bg: pal.badBg, line: pal.badLine, ink: pal.badInk }
				: v === "clean"
					? { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk }
					: v === "partial"
						? { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk }
						: { bg: pal.cardSoft, line: pal.line, ink: pal.textSoft };
		const isTcp = bc.mode === "tcp";
		const labels = isTcp
			? {
					blocked: isEn ? "X · Port blocked" : "× · 端口不可达",
					clean: isEn ? "✓ Port open" : "✓ 端口可达",
					partial: isEn ? "! Partly unreachable" : "! 部分节点端口不通",
					unreachable: isEn ? "? Port unreachable" : "? 端口不可达",
					unknown: isEn ? "? No usable result" : "? 暂无有效结果",
				}
			: {
					blocked: isEn ? "B · Blocked" : "墙 · IP 已被墙",
					clean: isEn ? "✓ Not blocked" : "✓ 未被墙",
					partial: isEn ? "! Partly unreachable" : "! 部分国内节点不通",
					unreachable: isEn ? "? Inconclusive" : "? 无法判定",
					unknown: isEn ? "? No usable result" : "? 暂无有效结果",
				};
		bcPill = { ...style, text: labels[v] || labels.unknown };
	}
	let bcPillW = 0;
	if (bcPill) {
		ctx.font = `800 12px ${fontUi}`;
		bcPillW = Math.min(280, Math.ceil(ctx.measureText(bcPill.text).width + 26));
	}
	ctx.fillStyle = pal.text;
	ctx.font = `800 27px ${fontMono}`;
	const ipMaxW = Math.max(90, innerW - 230 - (bcPill ? bcPillW + 12 : 0));
	const ipText = fitText(ctx, displayIp, ipMaxW);
	ctx.fillText(ipText, innerX, headerY + 23);
	if (bcPill) {
		const ipW = ctx.measureText(ipText).width;
		drawPill(ctx, innerX + ipW + 10, headerY + 4, bcPill.text, {
			bg: bcPill.bg,
			line: bcPill.line,
			ink: bcPill.ink,
			font: `800 12px ${fontUi}`,
			height: 26,
			padX: 12,
			maxW: 280,
		});
	}

	const originTag = orig.isBroadcast
		? isEn ? `Broadcast (${regCc}→${useCc})` : `广播 IP (${regCc}→${useCc})`
		: orig.isNative
			? isEn ? `Native (${regCc})` : `原生 IP (${regCc})`
			: "-";
	const rpkiTag = data.rpki?.state === "valid" ? "RPKI Valid ✓" : `RPKI: ${data.rpki?.state || "-"}`;
	const dedupGeo = Array.from(
		new Set(
			String(data.location || "")
				.split(/[·,]/)
				.map((s) => s.trim())
				.filter(Boolean),
		),
	)
		.slice(0, 2)
		.join(" · ");
	const cnSummary =
		bc && bc.cn
			? isEn
				? `CN ${bc.cn.reachable ?? 0}/${bc.cn.total ?? 0} reachable`
				: `大陆可达 ${bc.cn.reachable ?? 0}/${bc.cn.total ?? 0}`
			: "";
	const subMeta = [data.version || "IPv4", originTag, dedupGeo || useCc, orig.rir || "", rpkiTag, cnSummary]
		.filter(Boolean)
		.join("  ·  ");

	ctx.fillStyle = pal.textSoft;
	ctx.font = `600 12px ${fontUi}`;
	ctx.fillText(fitText(ctx, subMeta, innerW - 230), innerX, headerY + 44);

	const privText = maskIp
		? isEn ? "Privacy Masked · Shareable" : "已隐私打码 · 可安全分享"
		: isEn ? "Full IP Shown" : "完整 IP 原文展示";
	const privStyle = maskIp
		? { bg: pal.oliveBg, line: pal.oliveLine, ink: pal.oliveInk }
		: { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk };
	ctx.font = `700 12px ${fontUi}`;
	const privW = Math.min(220, Math.ceil(ctx.measureText(privText).width + 26));
	drawPill(ctx, innerX + innerW - privW, headerY + 6, privText, {
		...privStyle,
		font: `700 12px ${fontUi}`,
		height: 27,
		padX: 13,
		maxW: 220,
	});

	// Row 1：双栏 Bento 核心指标卡
	const row1Y = headerY + 60;
	const row1Gap = 14;
	const row1W = (innerW - row1Gap) / 2;
	const row1H = 140;

	// 左卡：IP 纯净度打分 + 多库类型投票共识 + ASN
	drawRoundedRect(ctx, innerX, row1Y, row1W, row1H, 14);
	ctx.fillStyle = scoreStyle.score >= 70 ? pal.oliveBg : scoreStyle.score >= 50 ? pal.warnBg : pal.terraBg;
	ctx.fill();
	ctx.strokeStyle = scoreStyle.score >= 70 ? pal.oliveLine : scoreStyle.score >= 50 ? pal.warnLine : pal.terraLine;
	ctx.lineWidth = 1.2;
	ctx.stroke();

	ctx.fillStyle = pal.textSoft;
	ctx.font = `700 12px ${fontUi}`;
	ctx.fillText(isEn ? "IP Purity Score" : "IP 纯净度打分", innerX + 18, row1Y + 24);

	ctx.fillStyle = scoreStyle.color;
	ctx.font = `800 40px ${fontMono}`;
	const scTxt = String(scoreStyle.score);
	ctx.fillText(scTxt, innerX + 18, row1Y + 72);
	const scW = ctx.measureText(scTxt).width;

	ctx.fillStyle = pal.textSoft;
	ctx.font = `700 14.5px ${fontMono}`;
	ctx.fillText("/ 100", innerX + 18 + scW + 6, row1Y + 70);

	drawPill(ctx, innerX + 18 + scW + 58, row1Y + 47, scoreStyle.label, {
		bg: scoreStyle.color,
		line: scoreStyle.color,
		ink: "#ffffff",
		font: `800 12px ${fontUi}`,
		height: 24,
		padX: 11,
		maxW: 135,
	});

	const consensusLabel = isEn ? nq.ipTypeConsensus?.summaryEn : nq.ipTypeConsensus?.summaryZh;
	const asnLine = [data.asn, data.isp].filter((x) => x && x !== "-").join(" · ") || "-";
	ctx.fillStyle = pal.textSoft;
	ctx.font = `600 11.5px ${fontUi}`;
	ctx.fillText(fitText(ctx, `ASN / ISP: ${asnLine}`, row1W - 36), innerX + 18, row1Y + 104);
	ctx.fillStyle = pal.oliveInk;
	ctx.font = `700 11.5px ${fontUi}`;
	ctx.fillText(
		fitText(
			ctx,
			`${isEn ? "Multi-DB Votes" : "多库类型共识"}: ${consensusLabel || "-"}`,
			row1W - 36,
		),
		innerX + 18,
		row1Y + 124,
	);

	// 右卡：NQ 综合风险与防送中 + 6 段刻度尺
	const rCardX = innerX + row1W + row1Gap;
	const gRisk = data.geoCompare?.googleCnRisk;
	const km = data.geoCompare?.maxDistanceKm ?? 0;
	const driftVal =
		!gRisk || gRisk.level === "clean" || gRisk.level === "none"
			? `${isEn ? "No Drift" : "未见送中"} · ${km}km`
			: gRisk.level === "high"
				? `${isEn ? "CN Drift" : "疑似送中"} · ${km}km`
				: gRisk.level === "cn"
					? isEn ? "CN Direct" : "大陆直连"
					: `${isEn ? "Shifted" : "定位偏移"} · ${km}km`;
	const rightTone =
		riskVal < 25
			? { bg: pal.blueBg, line: pal.blueLine, ink: pal.blueInk }
			: { bg: pal.terraBg, line: pal.terraLine, ink: pal.terraInk };

	drawRoundedRect(ctx, rCardX, row1Y, row1W, row1H, 14);
	ctx.fillStyle = rightTone.bg;
	ctx.fill();
	ctx.strokeStyle = rightTone.line;
	ctx.lineWidth = 1.2;
	ctx.stroke();

	ctx.fillStyle = pal.textSoft;
	ctx.font = `700 12px ${fontUi}`;
	ctx.fillText(isEn ? "NQ Risk & Anti-CN-Drift" : "NQ 综合风险与防送中", rCardX + 18, row1Y + 24);

	ctx.font = `700 11.5px ${fontUi}`;
	const driftPillW = Math.min(185, Math.ceil(ctx.measureText(driftVal).width + 20));
	drawPill(ctx, rCardX + row1W - 18 - driftPillW, row1Y + 11, driftVal, {
		bg: pal.card,
		line: rightTone.line,
		ink: rightTone.ink,
		font: `700 11.5px ${fontUi}`,
		height: 22,
		padX: 10,
		maxW: 185,
	});

	ctx.fillStyle = riskStyle.color;
	ctx.font = `800 33px ${fontMono}`;
	const rkTxt = `${riskVal}%`;
	ctx.fillText(rkTxt, rCardX + 18, row1Y + 69);
	const rkW = ctx.measureText(rkTxt).width;

	ctx.fillStyle = pal.textSoft;
	ctx.font = `600 12px ${fontUi}`;
	ctx.fillText(
		`${isEn ? "Blacklists" : "16 路黑名单"}: ${blSum.listedCount}/${blSum.total} ${isEn ? "Hit" : "命中"} (Mail: ${blSum.mailCount})`,
		rCardX + 18 + rkW + 12,
		row1Y + 66,
	);

	// 6 段风险刻度尺
	const barX = rCardX + 18;
	const barW = row1W - 36;
	const barY = row1Y + 92;
	const barH = 10;
	const segs = [
		{ pct: 0.15, color: "#15803d" },
		{ pct: 0.1, color: "#22c55e" },
		{ pct: 0.15, color: "#84cc16" },
		{ pct: 0.1, color: "#eab308" },
		{ pct: 0.2, color: "#f97316" },
		{ pct: 0.3, color: "#ef4444" },
	];
	ctx.save();
	drawRoundedRect(ctx, barX, barY, barW, barH, 5);
	ctx.clip();
	let sx = barX;
	segs.forEach((s) => {
		const sw = barW * s.pct;
		ctx.fillStyle = s.color;
		ctx.fillRect(sx, barY, sw + 0.5, barH);
		sx += sw;
	});
	ctx.restore();

	const pinX = barX + (barW * riskVal) / 100;
	ctx.fillStyle = riskStyle.color;
	ctx.beginPath();
	ctx.arc(pinX, barY + barH / 2, 7, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = "#ffffff";
	ctx.lineWidth = 2;
	ctx.stroke();

	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 10.5px ${fontMono}`;
	ctx.fillText("0     15     25       40     50        70                    100", barX, row1Y + 123);

	// Row 2：IPQuality 风格多库 IP 类型属性交叉判定矩阵 (使用类型 + 公司类型)
	const row2Y = row1Y + row1H + 12;
	const row2H = 114;
	drawRoundedRect(ctx, innerX, row2Y, innerW, row2H, 13);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.1;
	ctx.stroke();

	ctx.fillStyle = pal.text;
	ctx.font = `800 12.5px ${fontUi}`;
	ctx.fillText(isEn ? "Multi-DB IP Type Attribution" : "多库 IP 类型属性交叉判定", innerX + 16, row2Y + 23);

	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 11px ${fontMono}`;
	ctx.textAlign = "right";
	ctx.fillText(
		fitText(ctx, `${regCc} → ${useCc}  ·  CIDR: ${displayRange}`, 460),
		innerX + innerW - 16,
		row2Y + 23,
	);
	ctx.textAlign = "left";

	const typeCols = Array.isArray(nq.ipTypeMatrix) ? nq.ipTypeMatrix.slice(0, 6) : [];
	const labelColW = 88;
	const colsAreaW = innerW - 32 - labelColW;
	const colStep = typeCols.length ? colsAreaW / typeCols.length : colsAreaW;

	ctx.fillStyle = pal.textSoft;
	ctx.font = `700 11px ${fontUi}`;
	ctx.fillText(isEn ? "Database" : "数据库", innerX + 16, row2Y + 45);
	ctx.fillText(isEn ? "Usage" : "使用类型", innerX + 16, row2Y + 71);
	ctx.fillText(isEn ? "Company" : "公司类型", innerX + 16, row2Y + 97);

	typeCols.forEach((col, i) => {
		const centerX = innerX + 16 + labelColW + colStep * (i + 0.5);
		ctx.fillStyle = pal.text;
		ctx.font = `700 11.5px ${fontUi}`;
		ctx.textAlign = "center";
		ctx.fillText(fitText(ctx, col.name, colStep - 8), centerX, row2Y + 45);
		ctx.textAlign = "left";

		const uMeta = getTypeStyleAndText(col.usageType, pal, isEn);
		const cMeta = getTypeStyleAndText(col.companyType, pal, isEn);
		const pw = 62;
		drawPill(ctx, centerX - pw / 2, row2Y + 55, uMeta.text, {
			bg: uMeta.bg,
			line: uMeta.line,
			ink: uMeta.ink,
			font: `700 11px ${fontUi}`,
			height: 21,
			padX: 12,
			maxW: pw,
		});
		drawPill(ctx, centerX - pw / 2, row2Y + 82, cMeta.text, {
			bg: cMeta.bg,
			line: cMeta.line,
			ink: cMeta.ink,
			font: `700 11px ${fontUi}`,
			height: 21,
			padX: 12,
			maxW: pw,
		});
	});

	// Row 3：多库风险评分 & IP 纯净度因子统计（聚焦服务器/滥用/爬虫/Tor/黑名单，不混入代理标签）
	const row3Y = row2Y + row2H + 12;
	const row3H = 104;
	drawRoundedRect(ctx, innerX, row3Y, innerW, row3H, 13);
	ctx.fillStyle = pal.cardSoft;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.1;
	ctx.stroke();

	ctx.fillStyle = pal.text;
	ctx.font = `800 12.5px ${fontUi}`;
	ctx.fillText(isEn ? "Multi-DB Risk Scores & Cross-DB Purity Tally" : "多库客观评分 & IP 纯净度因子统计", innerX + 16, row3Y + 23);

	const rBars = (Array.isArray(nq.riskBars) ? nq.riskBars : []).slice(0, 6);
	let rx = innerX + 16;
	const ry = row3Y + 34;
	rBars.forEach((b) => {
		const isGood = b.score < 25;
		const isWarn = b.score >= 25 && b.score < 50;
		const st = isGood
			? { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk }
			: isWarn
				? { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk }
				: { bg: pal.badBg, line: pal.badLine, ink: pal.badInk };
		const bName = isEn && b.nameEn ? b.nameEn : b.name;
		const used = drawPill(ctx, rx, ry, `${bName} ${b.display}`, {
			...st,
			font: `700 11px ${fontUi}`,
			height: 24,
			padX: 9,
			maxW: 152,
		});
		rx += used + 7;
	});

	// 统计跨库纯净因子命中比率 + 黑名单摘要
	const rfCols = Array.isArray(nq.riskFactorMatrix) ? nq.riskFactorMatrix : [];
	const tallyDefs = [
		{ key: "server", zh: "服务器", en: "Server" },
		{ key: "abuser", zh: "滥用", en: "Abuser" },
		{ key: "bot", zh: "机器人", en: "Bot" },
		{ key: "tor", zh: "Tor", en: "Tor" },
	];
	let fx = innerX + 16;
	const fy = row3Y + 67;
	tallyDefs.forEach((def) => {
		const validCols = rfCols.filter((c) => typeof c[def.key] === "boolean");
		const hits = validCols.filter((c) => c[def.key] === true);
		const label = isEn ? def.en : def.zh;
		const txt =
			validCols.length === 0
				? `${label}: -`
				: hits.length === 0
					? `${label} 0/${validCols.length} ✓`
					: `${label} ${hits.length}/${validCols.length} !`;
		const st =
			hits.length > 0
				? { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk }
				: validCols.length === 0
					? { bg: pal.card, line: pal.line, ink: pal.textFaint }
					: { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk };
		const used = drawPill(ctx, fx, fy, txt, {
			...st,
			font: `700 11px ${fontUi}`,
			height: 24,
			padX: 10,
			maxW: 138,
		});
		fx += used + 7;
	});
	const blPillTxt =
		blSum.listedCount > 0
			? isEn ? `Threat BL ${blSum.listedCount}/${blSum.total} !` : `高危命中 ${blSum.listedCount}/${blSum.total} !`
			: isEn ? `Threat BL 0/${blSum.total} ✓` : `高危命中 0/${blSum.total} ✓`;
	const blPillUsed = drawPill(ctx, fx, fy, blPillTxt, {
		...(blSum.listedCount > 0 ? { bg: pal.badBg, line: pal.badLine, ink: pal.badInk } : { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk }),
		font: `700 11px ${fontUi}`,
		height: 24,
		padX: 10,
		maxW: 155,
	});
	fx += blPillUsed + 7;
	const mailPillTxt =
		blSum.mailCount > 0
			? isEn ? `Mail BL ${blSum.mailCount} !` : `邮件名单 ${blSum.mailCount} !`
			: isEn ? "Mail BL 0 ✓" : "邮件名单 0 ✓";
	drawPill(ctx, fx, fy, mailPillTxt, {
		...(blSum.mailCount > 0 ? { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk } : { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk }),
		font: `700 11px ${fontUi}`,
		height: 24,
		padX: 10,
		maxW: 135,
	});

	// Row 4：多源地理定位交叉对比与防送中判定 (5×2)
	const row4Y = row3Y + row3H + 12;
	const row4H = 196;
	drawRoundedRect(ctx, innerX, row4Y, innerW, row4H, 13);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.1;
	ctx.stroke();

	const mPad = 16;
	const mGap = 9;
	const mColW = (innerW - mPad * 2 - mGap * 4) / 5;
	const mRowH = 70;
	const mGridY = row4Y + 35;

	ctx.fillStyle = pal.text;
	ctx.font = `800 12.5px ${fontUi}`;
	ctx.fillText(
		isEn ? `Multi-Source Geolocation Cross-Check (Consensus ${useCc})` : `多源地理位置交叉对比与防送中判定（共识 ${useCc}）`,
		innerX + 16,
		row4Y + 23,
	);

	const geoSources = (Array.isArray(data.geoCompare?.sources) ? data.geoCompare.sources : []).slice(0, 10);
	const consensusCc = data.geoCompare?.consensusCountry || useCc;
	geoSources.forEach((s, idx) => {
		const col = idx % 5;
		const row = Math.floor(idx / 5);
		const mx = innerX + mPad + col * (mColW + mGap);
		const my = mGridY + row * (mRowH + 9);
		const isDrift = !s.isBilibili && consensusCc && s.countryCode && s.countryCode !== consensusCc;
		const st = s.isBilibili
			? { bg: pal.blueBg, line: pal.blueLine, ink: pal.blueInk }
			: isDrift
				? { bg: s.countryCode === "CN" ? pal.badBg : pal.warnBg, line: s.countryCode === "CN" ? pal.badLine : pal.warnLine, ink: s.countryCode === "CN" ? pal.badInk : pal.warnInk }
				: { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk };

		drawRoundedRect(ctx, mx, my, mColW, mRowH, 10);
		ctx.fillStyle = pal.cardSoft;
		ctx.fill();
		ctx.strokeStyle = st.line;
		ctx.lineWidth = 1.1;
		ctx.stroke();

		ctx.fillStyle = pal.text;
		ctx.font = `800 12px ${fontUi}`;
		ctx.fillText(fitText(ctx, s.provider, mColW - 18), mx + 9, my + 19);

		const cityTxt = [s.countryCode || "-", s.city || ""].filter(Boolean).join(" · ");
		drawPill(ctx, mx + 9, my + 27, cityTxt, {
			...st,
			font: `700 10.5px ${fontUi}`,
			height: 20,
			padX: 7,
			maxW: mColW - 18,
		});

		ctx.fillStyle = pal.textFaint;
		ctx.font = `600 10px ${fontUi}`;
		ctx.fillText(fitText(ctx, s.isp || (s.isBilibili ? "国内参考" : "-"), mColW - 18), mx + 9, my + 60);
	});

	// 底部极简三段式小字水印（运行时域名）
	const dateNow = new Date();
	const dateStr = `${dateNow.getFullYear()}-${String(dateNow.getMonth() + 1).padStart(2, "0")}-${String(dateNow.getDate()).padStart(2, "0")}`;
	const part1 = isEn ? "Dingdang × IP Test  ·  " : "叮当 × IP 质量体检  ·  ";
	const part2 = window.location.host || window.location.hostname || "";
	const part3 = isEn
		? `  ·  ${maskIp ? "Privacy Masked" : "Full Report"}  ·  ${dateStr}`
		: `  ·  ${maskIp ? "隐私打码" : "原文展示"}  ·  检测日 ${dateStr}`;

	const footerY = pad + cardH - 14;
	ctx.font = `600 11.5px ${fontUi}`;
	const w1 = ctx.measureText(part1).width;
	ctx.font = `700 11.5px ${fontUi}`;
	const w2 = ctx.measureText(part2).width;
	ctx.font = `600 11.5px ${fontUi}`;
	const w3 = ctx.measureText(part3).width;
	const startX = (W - (w1 + w2 + w3)) / 2;

	ctx.textAlign = "left";
	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 11.5px ${fontUi}`;
	ctx.fillText(part1, startX, footerY);

	ctx.fillStyle = pal.accent;
	ctx.font = `700 11.5px ${fontUi}`;
	ctx.fillText(part2, startX + w1, footerY);

	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 11.5px ${fontUi}`;
	ctx.fillText(part3, startX + w1 + w2, footerY);

	return canvas.toDataURL("image/png");
}

/* -------------------------------------------------------------------------- */
/* IP 墙了没：探测结果截图 / MTR 报告截图（沿用同一套 Bento 卡片视觉）             */
/* -------------------------------------------------------------------------- */

const CAPTURE_CITY_ZH = {
	Chengdu: "成都",
	Chongqing: "重庆",
	Guangzhou: "广州",
	Nanjing: "南京",
	Jiangsu: "江苏",
	Lishui: "丽水",
	Qingdao: "青岛",
	Shanghai: "上海",
};

const CAPTURE_PROVIDER_ZH = {
	Tencent: "腾讯云",
	Aliyun: "阿里云",
	"China Telecom": "中国电信",
	"China Unicom": "中国联通",
	"China Mobile": "中国移动",
};

function captureLocationLabel(location, isEn) {
	return formatNodeLocation(location, isEn);
}

function captureProviderLabel(provider, isEn) {
	return formatNodeProvider(provider, isEn);
}

function wrapCanvasLines(ctx, text, maxWidth) {
	const out = [];
	const lines = String(text == null ? "" : text).split(/\r?\n/);
	for (const raw of lines) {
		if (!raw) {
			out.push("");
			continue;
		}
		let current = "";
		for (const ch of raw) {
			if (current && ctx.measureText(current + ch).width > maxWidth) {
				out.push(current);
				current = ch;
			} else {
				current += ch;
			}
		}
		out.push(current);
	}
	return out;
}

function drawCaptureSparkline(ctx, x, y, w, h, samples, color) {
	const vals = (Array.isArray(samples) ? samples : []).map((item) => {
		if (typeof item === "number") return item;
		if (item && typeof item === "object" && typeof item.v === "number") return item.v;
		return null;
	});
	const points = vals.map((v, i) => ({ v, i })).filter((p) => p.v !== null);
	if (!points.length) return;
	const min = Math.min(...points.map((p) => p.v));
	const max = Math.max(...points.map((p) => p.v));
	const range = max - min;
	const step = vals.length > 1 ? w / (vals.length - 1) : 0;
	const yOf = (v) => (range === 0 ? y + h / 2 : y + 2 + (1 - (v - min) / range) * (h - 4));
	ctx.save();
	ctx.strokeStyle = color;
	ctx.lineWidth = 1.4;
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	ctx.beginPath();
	if (points.length === 1) {
		const py = yOf(points[0].v);
		ctx.moveTo(x, py);
		ctx.lineTo(x + w, py);
	} else {
		let started = false;
		for (let i = 0; i < vals.length; i += 1) {
			const v = vals[i];
			if (v === null) {
				started = false;
				continue;
			}
			const px = x + step * i;
			const py = yOf(v);
			if (!started) {
				ctx.moveTo(px, py);
				started = true;
			} else {
				ctx.lineTo(px, py);
			}
		}
	}
	ctx.stroke();
	ctx.restore();
}

function drawCaptureFooter(ctx, W, H, pad, pal, isEn, maskIp, dateStr, host, fontUi) {
	const part1 = isEn ? "Dingdang × IP Test  ·  " : "叮当 × IP Test  ·  ";
	const part2 = host || "";
	const part3 = isEn
		? `  ·  ${maskIp ? "Privacy Masked" : "Full View"}  ·  ${dateStr}`
		: `  ·  ${maskIp ? "隐私打码" : "原文展示"}  ·  截图日 ${dateStr}`;
	const footerY = H - pad - 14;
	ctx.font = `600 11.5px ${fontUi}`;
	const w1 = ctx.measureText(part1).width;
	ctx.font = `700 11.5px ${fontUi}`;
	const w2 = ctx.measureText(part2).width;
	ctx.font = `600 11.5px ${fontUi}`;
	const w3 = ctx.measureText(part3).width;
	const startX = (W - (w1 + w2 + w3)) / 2;

	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 11.5px ${fontUi}`;
	ctx.fillText(part1, startX, footerY);
	ctx.fillStyle = pal.accent;
	ctx.font = `700 11.5px ${fontUi}`;
	ctx.fillText(part2, startX + w1, footerY);
	ctx.fillStyle = pal.textFaint;
	ctx.font = `600 11.5px ${fontUi}`;
	ctx.fillText(part3, startX + w1 + w2, footerY);
}

function drawCapturePrivacyPill(ctx, x, y, pal, isEn, maskIp, fontUi) {
	const text = isEn
		? maskIp
			? "Privacy masked"
			: "Full IP"
		: maskIp
			? "已隐私打码"
			: "完整 IP";
	ctx.font = `700 10.5px ${fontUi}`;
	const maxW = 150;
	const w = Math.min(maxW, Math.ceil(ctx.measureText(text).width + 20));
	drawPill(ctx, x + maxW - w, y, text, {
		bg: maskIp ? pal.oliveBg : pal.warnBg,
		line: maskIp ? pal.oliveLine : pal.warnLine,
		ink: maskIp ? pal.oliveInk : pal.warnInk,
		font: `700 10.5px ${fontUi}`,
		height: 22,
		padX: 10,
		maxW,
	});
	return w;
}

function captureVerdict(data, isEn, pal) {
	const mode = data.mode || "ping";
	const verdict = data.verdict || "unknown";
	if (mode === "dns") {
		return {
			mark: "D",
			label: t("blockVerdictDns"),
			bg: pal.blueBg,
			line: pal.blueLine,
			ink: pal.blueInk,
		};
	}
	const isTcp = mode === "tcp";
	const labels = isTcp
		? {
				blocked: t("blockVerdictTcpBlocked"),
				clean: t("blockVerdictTcpOpen"),
				partial: t("blockVerdictTcpPartial"),
				unreachable: t("blockVerdictTcpUnreachable"),
				unknown: t("blockVerdictTcpUnknown"),
			}
		: {
				blocked: t("blockVerdictBlocked"),
				clean: t("blockVerdictClean"),
				partial: t("blockVerdictPartial"),
				unreachable: t("blockVerdictUnreachable"),
				unknown: t("blockVerdictUnknown"),
			};
	const style =
		verdict === "blocked"
			? { bg: pal.badBg, line: pal.badLine, ink: pal.badInk }
			: verdict === "clean"
				? { bg: pal.goodBg, line: pal.goodLine, ink: pal.goodInk }
				: verdict === "partial"
					? { bg: pal.warnBg, line: pal.warnLine, ink: pal.warnInk }
					: { bg: pal.cardSoft, line: pal.line, ink: pal.textSoft };
	let mark;
	if (isTcp) {
		mark = verdict === "blocked" ? (isEn ? "X" : "×") : verdict === "clean" ? "✓" : verdict === "partial" ? "!" : "?";
	} else {
		mark = verdict === "blocked" ? (isEn ? "B" : "墙") : verdict === "clean" ? "✓" : verdict === "partial" ? "!" : "?";
	}
	return { mark, label: labels[verdict] || labels.unknown, ...style };
}

function captureTimeText(iso, isEn) {
	const d = iso ? new Date(iso) : new Date();
	if (Number.isNaN(d.getTime())) return "-";
	return d.toLocaleString(isEn ? "en-US" : "zh-CN", { hour12: false });
}

/**
 * 渲染「IP 墙了没」探测结果截图：同系 Bento 卡片风格，包含判定、汇总指标、中国节点明细与走势，
 * 可在弹窗里缩放预览、复制或下载 PNG。隐私打码规则与 IP 质量卡片一致。
 */
export function renderBlockCaptureDataUrl({ data, maskIp = true }) {
	const W = 960;
	const mode = data.mode || "ping";
	const isDns = mode === "dns";
	const H = isDns ? 860 : 760;
	const scale = 2;
	const canvas = document.createElement("canvas");
	canvas.width = W * scale;
	canvas.height = H * scale;
	const ctx = canvas.getContext("2d");
	ctx.scale(scale, scale);

	const pal = getThemePalette();
	const isEn = getLang() === "en";
	const fontUi = '"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
	const fontMono = 'Consolas,"SFMono-Regular",Menlo,monospace';
	const isTcp = mode === "tcp";
	const cn = data.cn || {};
	const global = data.global || {};

	ctx.fillStyle = pal.bg;
	ctx.fillRect(0, 0, W, H);
	const pad = 24;
	const cardW = W - pad * 2;
	const cardH = H - pad * 2;
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.5;
	ctx.stroke();
	ctx.save();
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.clip();
	ctx.fillStyle = pal.accent;
	ctx.fillRect(pad, pad, cardW, 5);
	ctx.restore();

	const innerX = pad + 26;
	const innerW = cardW - 56;

	// 抬头
	ctx.fillStyle = pal.textFaint;
	ctx.font = `700 11.5px ${fontUi}`;
	ctx.fillText(t("blockPageTitle"), innerX, pad + 30);
	drawCapturePrivacyPill(ctx, innerX + innerW - 150, pad + 16, pal, isEn, maskIp, fontUi);

	const badge = captureVerdict(data, isEn, pal);
	const badgeText = `${badge.mark} · ${badge.label}`;
	ctx.font = `800 12.5px ${fontUi}`;
	const badgeW = Math.min(280, Math.ceil(ctx.measureText(badgeText).width + 24));
	drawPill(ctx, innerX + innerW - badgeW, 70, badgeText, {
		bg: badge.bg,
		line: badge.line,
		ink: badge.ink,
		font: `800 12.5px ${fontUi}`,
		height: 28,
		padX: 12,
		maxW: 280,
	});

	const targetRaw = data.target || data.host || "-";
	const maskedTarget = maskIp ? maskIpForCard(targetRaw, true) : targetRaw;
	const displayTarget = isTcp && data.port ? `${maskedTarget}:${data.port}` : maskedTarget;
	ctx.fillStyle = pal.text;
	ctx.font = `800 27px ${fontMono}`;
	ctx.fillText(fitText(ctx, displayTarget, innerW - badgeW - 16), innerX, 93);

	// 命令 / 版本 / 端口 / 设置 / 解析 等标签
	let tagX = innerX;
	const tags = [];
	if (data.command) tags.push(String(data.command));
	if (data.version) tags.push(String(data.version));
	if (isTcp && data.port) tags.push(`port ${data.port}`);
	if (data.intervalS != null) tags.push(`interval ${data.intervalS}s`);
	tags.push(`dense mode: ${data.denseMode ? "yes" : "no"}`);
	if (data.dns) tags.push(`${data.dns.type || "A"} @ ${data.dns.nameserver || "-"}`);
	if (data.resolved && data.resolved !== targetRaw) {
		const res = maskIp ? maskIpForCard(data.resolved, true) : data.resolved;
		tags.push(`${t("blockResolved")} ${res}`);
	}
	for (const tag of tags) {
		ctx.font = `700 10.5px ${fontUi}`;
		const maxTagW = Math.min(190, Math.ceil(ctx.measureText(tag).width + 18));
		if (tagX + maxTagW > innerX + innerW) break;
		const used = drawPill(ctx, tagX, 108, tag, {
			bg: pal.blueBg,
			line: pal.blueLine,
			ink: pal.blueInk,
			font: `700 10.5px ${fontUi}`,
			height: 21,
			padX: 9,
			maxW: 190,
		});
		tagX += used + 6;
	}

	const c = data.context || {};
	const contextParts = [];
	if (c.allocation) contextParts.push(c.allocation);
	if (c.asn) contextParts.push(`${c.asn}${c.asName ? ` ${c.asName}` : ""}`);
	if (c.country) contextParts.push(c.country);
	if (c.tag) contextParts.push(`[${c.tag}]`);
	ctx.fillStyle = pal.textSoft;
	ctx.font = `600 11px ${fontUi}`;
	ctx.fillText(fitText(ctx, contextParts.join("  ·  ") || "-", innerW), innerX, 151);

	// 汇总指标
	const cnReach = Number(cn.reachable) || 0;
	const cnTimeout = Number(cn.timeout) || 0;
	const cnTotal = Number(cn.total) || 0;
	const globalReach = Number(global.reachable) || 0;
	const globalTimeout = Number(global.timeout) || 0;
	const globalTotal = Number(global.total) || 0;
	const globalMedian =
		typeof global.medianRttMs === "number" ? `${global.medianRttMs} ms` : "-";
	const elapsed =
		typeof data.elapsedMs === "number" ? `${(data.elapsedMs / 1000).toFixed(1)} s` : "-";
	const metrics = [
		[t("blockStatCnReach"), `${cnReach}/${cnTotal}`, cnReach > 0 ? pal.goodInk : cnTimeout > 0 ? pal.badInk : pal.textSoft],
		[t("blockStatCnTimeout"), `${cnTimeout}/${cnTotal}`, cnTimeout > 0 ? pal.badInk : pal.goodInk],
		[t("blockStatGlobalReach"), `${globalReach}/${globalTotal}`, globalReach > 0 ? pal.goodInk : pal.textSoft],
		[t("blockStatGlobalTimeout"), `${globalTimeout}/${globalTotal}`, globalTimeout > 0 ? pal.warnInk : pal.goodInk],
		[t("blockStatMedianRtt"), isDns ? "-" : globalMedian, pal.text],
		[t("blockStatElapsed"), elapsed, pal.text],
	];
	const mGap = 8;
	const mW = (innerW - mGap * 5) / 6;
	const mY = 165;
	const mH = 56;
	metrics.forEach(([label, value, color], idx) => {
		const mx = innerX + idx * (mW + mGap);
		drawRoundedRect(ctx, mx, mY, mW, mH, 10);
		ctx.fillStyle = pal.cardSoft;
		ctx.fill();
		ctx.strokeStyle = pal.line;
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.fillStyle = pal.textSoft;
		ctx.font = `700 10px ${fontUi}`;
		ctx.fillText(fitText(ctx, label, mW - 16), mx + 9, mY + 17);
		ctx.fillStyle = color;
		ctx.font = `800 14px ${fontMono}`;
		ctx.fillText(fitText(ctx, value, mW - 16), mx + 9, mY + 39);
	});

	// 中国节点明细
	ctx.fillStyle = pal.text;
	ctx.font = `800 13px ${fontUi}`;
	ctx.fillText(isDns ? t("blockDnsTableTitle") : t("blockTableTitle"), innerX, 248);
	const countText = `${cnReach}/${cnTotal}`;
	ctx.font = `700 11px ${fontMono}`;
	const countW = Math.min(120, Math.ceil(ctx.measureText(countText).width + 18));
	drawPill(ctx, innerX + innerW - countW, 233, countText, {
		bg: cnReach === 0 && cnTimeout > 0 ? pal.badBg : pal.cardSoft,
		line: cnReach === 0 && cnTimeout > 0 ? pal.badLine : pal.line,
		ink: cnReach === 0 && cnTimeout > 0 ? pal.badInk : pal.textSoft,
		font: `700 11px ${fontMono}`,
		height: 22,
		padX: 9,
		maxW: 120,
	});

	const tableTop = 258;
	const headerH = 26;
	const rowH = isDns ? 34 : 26;
	const tableMaxBottom = H - 100;
	const maxRows = Math.max(1, Math.floor((tableMaxBottom - tableTop - headerH) / rowH));
	const cnNodes = Array.isArray(cn.nodes) ? cn.nodes.slice(0, maxRows) : [];
	const tableH = headerH + Math.max(1, cnNodes.length) * rowH;

	drawRoundedRect(ctx, innerX, tableTop, innerW, tableH, 10);
	ctx.fillStyle = pal.cardSoft;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1;
	ctx.stroke();

	const cols = isDns
		? [
				{ key: "node", w: 190, label: t("blockTableNode") },
				{ key: "provider", w: 120, label: t("blockTableProvider") },
				{ key: "status", w: 64, label: t("blockTableStatus") },
				{ key: "answer", w: 486, label: t("blockTableDnsResult") },
			]
		: [
				{ key: "node", w: 180, label: t("blockTableNode") },
				{ key: "provider", w: 110, label: t("blockTableProvider") },
				{ key: "status", w: 56, label: t("blockTableStatus") },
				{ key: "loss", w: 56, label: t("blockTableLoss") },
				{ key: "sent", w: 42, label: t("blockTableSent") },
				{ key: "last", w: 62, label: t("blockTableLast") },
				{ key: "avg", w: 62, label: t("blockTableAvg") },
				{ key: "best", w: 62, label: t("blockTableBest") },
				{ key: "worst", w: 62, label: t("blockTableWorst") },
				{ key: "stdev", w: 58, label: t("blockTableStdev") },
				{ key: "spark", w: 110, label: t("blockTableChart") },
			];
	const colX = [];
	let accX = innerX;
	for (const col of cols) {
		colX.push(accX);
		accX += col.w;
	}

	// 表头
	ctx.fillStyle = pal.textSoft;
	ctx.font = `700 10px ${fontUi}`;
	cols.forEach((col, idx) => {
		ctx.fillText(fitText(ctx, col.label, col.w - 14), colX[idx] + 8, tableTop + 17);
	});
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(innerX + 8, tableTop + headerH);
	ctx.lineTo(innerX + innerW - 8, tableTop + headerH);
	ctx.stroke();

	const displayCell = (text) =>
		typeof text === "number" ? `${text}` : text == null || text === "" ? "-" : String(text);
	const msCell = (v) => (typeof v === "number" ? String(v) : "-");

	if (!cnNodes.length) {
		ctx.fillStyle = pal.textFaint;
		ctx.font = `600 11px ${fontUi}`;
		ctx.fillText(t("blockStatusUnknown"), innerX + 12, tableTop + headerH + 18);
	} else {
		cnNodes.forEach((node, rowIdx) => {
			const ry = tableTop + headerH + rowIdx * rowH;
			if (rowIdx > 0) {
				ctx.strokeStyle = pal.line;
				ctx.beginPath();
				ctx.moveTo(innerX + 8, ry);
				ctx.lineTo(innerX + innerW - 8, ry);
				ctx.stroke();
			}
			const midY = ry + rowH / 2;
			const baseline = rowH >= 34 ? ry + 14 : ry + rowH / 2 + 4;

			// 节点
			ctx.fillStyle = pal.text;
			ctx.font = `800 11.5px ${fontUi}`;
			ctx.fillText(
				fitText(ctx, captureLocationLabel(node.location, isEn), cols[0].w - 52),
				colX[0] + 8,
				baseline,
			);
			ctx.fillStyle = pal.textFaint;
			ctx.font = `600 8.5px ${fontMono}`;
			ctx.fillText(fitText(ctx, node.id || "", 44), colX[0] + cols[0].w - 46, baseline);

			// 运营商 / 云商
			ctx.fillStyle = pal.textSoft;
			ctx.font = `600 10.5px ${fontUi}`;
			ctx.fillText(
				fitText(ctx, captureProviderLabel(node.provider, isEn), cols[1].w - 12),
				colX[1] + 6,
				baseline,
			);

			// 状态
			const ok = node.status === "ok";
			const timeout = node.status === "timeout";
			const statusText = ok
				? t("blockStatusReachable")
				: timeout
					? t("blockStatusTimeout")
					: t("blockStatusUnknown");
			const pillH = 17;
			drawPill(ctx, colX[2] + 4, midY - pillH / 2 - (rowH >= 34 ? 2 : 0), statusText, {
				bg: ok ? pal.goodBg : timeout ? pal.badBg : pal.card,
				line: ok ? pal.goodLine : timeout ? pal.badLine : pal.line,
				ink: ok ? pal.goodInk : timeout ? pal.badInk : pal.textSoft,
				font: `700 9px ${fontUi}`,
				height: pillH,
				padX: 6,
				maxW: cols[2].w - 8,
			});

			if (isDns) {
				const answer = node.text || "-";
				ctx.font = `500 9px ${fontMono}`;
				const lines = wrapCanvasLines(ctx, answer, cols[3].w - 16).slice(0, 2);
				if (answer && lines.length) {
					ctx.fillStyle = pal.textSoft;
					ctx.fillText(
						fitText(ctx, lines[0], cols[3].w - 16),
						colX[3] + 8,
						ry + 13,
					);
					if (lines[1] !== undefined) {
						ctx.fillText(
							fitText(ctx, lines[1], cols[3].w - 16),
							colX[3] + 8,
							ry + 25,
						);
					}
				}
				return;
			}

			const vals = [
				(typeof node.lossPct === "number" ? `${node.lossPct}%` : "-"),
				displayCell(node.sent),
				msCell(node.lastRttMs),
				msCell(typeof node.avgRttMs === "number" ? node.avgRttMs : node.rttMs),
				msCell(node.bestRttMs),
				msCell(node.worstRttMs),
				msCell(node.stdevMs),
			];
			ctx.fillStyle = pal.textSoft;
			ctx.font = `600 10px ${fontMono}`;
			vals.forEach((value, vi) => {
				const colIdx = vi + 3;
				ctx.fillText(
					fitText(ctx, value, cols[colIdx].w - 10),
					colX[colIdx] + 6,
					baseline,
				);
			});

			// 走势
			drawCaptureSparkline(
				ctx,
				colX[10] + 8,
				ry + 5,
				cols[10].w - 16,
				rowH - 10,
				node.samples,
				ok ? pal.blueInk : timeout ? pal.badInk : pal.textFaint,
			);
		});
	}

	// 说明（截到两行，避免压到水印）
	const note =
		mode === "dns" ? t("blockNoteDns") : mode === "tcp" ? t("blockNoteTcp") : t("blockNote");
	ctx.font = `500 9.5px ${fontUi}`;
	const noteLines = wrapCanvasLines(ctx, note, innerW).slice(0, 2);
	const noteTop = Math.min(tableTop + tableH + 18, H - 66);
	ctx.fillStyle = pal.textFaint;
	noteLines.forEach((line, idx) => {
		ctx.fillText(fitText(ctx, line, innerW), innerX, noteTop + idx * 13);
	});

	const now = new Date();
	const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
	drawCaptureFooter(ctx, W, H, pad, pal, isEn, maskIp, dateStr, window.location.host || window.location.hostname || "", fontUi);
	return canvas.toDataURL("image/png");
}

/**
 * 渲染单节点 MTR 报告截图（Bento 卡片风格，用于替代 ping.pe MTR 的 Copy as image）。
 */
export function renderMtrCaptureDataUrl({ text, target, nodeId, nodeLabel, checkedAt, maskIp = true }) {
	const W = 960;
	const scale = 2;
	const pal = getThemePalette();
	const isEn = getLang() === "en";
	const fontUi = '"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
	const fontMono = 'Consolas,"SFMono-Regular",Menlo,monospace';
	const pad = 24;
	const innerX = pad + 26;
	const innerW = W - pad * 2 - 52;

	const bodyFont = `500 10.5px ${fontMono}`;
	const bodyText = String(text || "").trim() || "-";
	const measureCanvas = document.createElement("canvas");
	const mctx = measureCanvas.getContext("2d");
	mctx.font = bodyFont;
	const wrapped = wrapCanvasLines(mctx, bodyText, innerW - 32).slice(0, 500);
	const lineH = 15;
	const bodyPad = 14;
	const bodyH = Math.max(60, wrapped.length * lineH + bodyPad * 2);
	const headerH = 148;
	const minH = 460;
	const H = Math.max(minH, headerH + bodyH + 58);

	const canvas = document.createElement("canvas");
	canvas.width = W * scale;
	canvas.height = H * scale;
	const ctx = canvas.getContext("2d");
	ctx.scale(scale, scale);

	ctx.fillStyle = pal.bg;
	ctx.fillRect(0, 0, W, H);
	const cardW = W - pad * 2;
	const cardH = H - pad * 2;
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.5;
	ctx.stroke();
	ctx.save();
	drawRoundedRect(ctx, pad, pad, cardW, cardH, 18);
	ctx.clip();
	ctx.fillStyle = pal.accent;
	ctx.fillRect(pad, pad, cardW, 5);
	ctx.restore();

	ctx.fillStyle = pal.textFaint;
	ctx.font = `700 11.5px ${fontUi}`;
	ctx.fillText(t("blockMtrTitle"), innerX, pad + 30);
	drawCapturePrivacyPill(ctx, innerX + innerW - 150, pad + 16, pal, isEn, maskIp, fontUi);

	const badgeText = `M · ${t("blockMtrBadge")}`;
	ctx.font = `800 12.5px ${fontUi}`;
	const badgeW = Math.min(260, Math.ceil(ctx.measureText(badgeText).width + 24));
	drawPill(ctx, innerX + innerW - badgeW, 70, badgeText, {
		bg: pal.blueBg,
		line: pal.blueLine,
		ink: pal.blueInk,
		font: `800 12.5px ${fontUi}`,
		height: 28,
		padX: 12,
		maxW: 260,
	});

	const displayTarget = maskIp
		? maskIpForCard(String(target || "-"), true)
		: String(target || "-");
	ctx.fillStyle = pal.text;
	ctx.font = `800 25px ${fontMono}`;
	ctx.fillText(fitText(ctx, displayTarget, innerW - badgeW - 16), innerX, 92);

	const label = [nodeLabel || "", nodeId ? `(${nodeId})` : ""].filter(Boolean).join(" ");
	const metaLine = `${label || "-"}  ·  ${captureTimeText(checkedAt, isEn)}`;
	ctx.fillStyle = pal.textSoft;
	ctx.font = `600 11px ${fontUi}`;
	ctx.fillText(fitText(ctx, metaLine, innerW), innerX, 118);

	const bodyTop = 134;
	drawRoundedRect(ctx, innerX, bodyTop, innerW, bodyH, 12);
	ctx.fillStyle = pal.cardSoft;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1;
	ctx.stroke();

	ctx.fillStyle = pal.text;
	ctx.font = bodyFont;
	wrapped.forEach((line, idx) => {
		ctx.fillText(line, innerX + 16, bodyTop + bodyPad + 11 + idx * lineH);
	});

	const now = new Date();
	const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
	drawCaptureFooter(ctx, W, H, pad, pal, isEn, maskIp, dateStr, window.location.host || window.location.hostname || "", fontUi);
	return canvas.toDataURL("image/png");
}

/**
 * 将生成的 PNG dataURL 写入系统剪贴板
 */
export async function copyDataUrlImageToClipboard(dataUrl) {
	if (!dataUrl || !navigator.clipboard?.write || typeof window.ClipboardItem !== "function") {
		return { ok: false, reason: "unsupported" };
	}
	try {
		const res = await fetch(dataUrl);
		const blob = await res.blob();
		await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
		return { ok: true };
	} catch (err) {
		return { ok: false, reason: err?.message || "denied" };
	}
}

/**
 * 触发 PNG 下载
 */
export function downloadDataUrl(dataUrl, filename) {
	const a = document.createElement("a");
	a.href = dataUrl;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
}
