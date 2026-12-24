/**
 * 真实地址生成器整页截图导出器（Canvas 2x，含头部、结果与历史记录）
 * 纯 Canvas 绘制，无第三方 DOM 截图库，结果与站点浅色主题一致。
 */

import { getLang, t } from "./i18n.js?v=d7ba7d2e0b";
import { maskIpForCard } from "./card-export.js?v=d7ba7d2e0b";
import { APP_VERSION } from "./version.js?v=d7ba7d2e0b";

function palette() {
	return {
		bg: "#f4f4f5",
		card: "#ffffff",
		cardSoft: "#fafafa",
		line: "#e2e0d8",
		text: "#1f1f1b",
		textSoft: "#57554d",
		textFaint: "#7d7b72",
		olive: "#3f5b1a",
		oliveSoft: "#f2f6eb",
		oliveLine: "#d2e2ba",
		blue: "#244f76",
		blueSoft: "#eff5fb",
		blueLine: "#c8dcef",
		terra: "#933e20",
		terraSoft: "#fdf3ee",
		terraLine: "#f0d3c6",
	};
}

function rounded(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

function fit(ctx, text, maxW) {
	const s = String(text == null ? "-" : text);
	if (ctx.measureText(s).width <= maxW) return s;
	let out = s;
	while (out.length > 3 && ctx.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
	return `${out}…`;
}

function pill(ctx, x, y, text, { bg, line, ink, font, height = 24, padX = 10, maxW = 260 }) {
	ctx.font = font;
	const label = fit(ctx, text, maxW - padX * 2);
	const w = Math.min(maxW, Math.ceil(ctx.measureText(label).width + padX * 2));
	rounded(ctx, x, y, w, height, height / 2);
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

function drawCardShell(ctx, x, y, w, h, accent, pal) {
	rounded(ctx, x, y, w, h, 16);
	ctx.fillStyle = pal.card;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1.2;
	ctx.stroke();
	ctx.fillStyle = accent;
	ctx.fillRect(x + 18, y, w - 36, 3);
}

function drawHeader(ctx, x, y, w, pal, isEn, data) {
	ctx.fillStyle = pal.olive;
	ctx.beginPath();
	ctx.arc(x + 30, y + 42, 6, 0, Math.PI * 2);
	ctx.fill();
	ctx.font = `800 22px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
	ctx.fillStyle = pal.text;
	ctx.fillText(isEn ? "Real Address Generator" : "真实地址生成器", x + 48, y + 49);
	ctx.font = `500 13px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
	ctx.fillStyle = pal.textFaint;
	ctx.fillText(
		isEn ? "IP → Identity & Street Address" : "IP → 身份与街道地址 · 基于本站 GeoIP 与公开数据源",
		x + 48,
		y + 72,
	);
	const status = data?.ok ? (isEn ? "Ready" : "已生成") : (isEn ? "Empty" : "待生成");
	pill(ctx, x + w - 92, y + 28, status, {
		bg: pal.oliveSoft, line: pal.oliveLine, ink: pal.olive,
		font: `700 12px -apple-system, sans-serif`, height: 26, maxW: 76,
	});
}

function drawMeta(ctx, x, y, w, pal, isEn, data) {
	const items = [
		isEn ? "Target" : "目标",
		isEn ? "Coords" : "坐标",
		isEn ? "Coordinates" : "坐标源",
		isEn ? "Email" : "邮箱源",
	];
	const vals = [
		maskIp && data?.target ? maskIpForCard(data.target, true) : (data?.target || "-"),
		`${data?.coords?.lat ?? "-"}, ${data?.coords?.lon ?? "-"}`,
		data?.sources?.coordinates || "-",
		data?.sources?.email || "-",
	];
	let cx = x;
	const cy = y + 20;
	for (let i = 0; i < items.length; i += 1) {
		const text = `${items[i]} ${vals[i]}`;
		ctx.font = `600 12px ui-monospace, SFMono-Regular, Menlo, monospace`;
		const used = pill(ctx, cx, cy, text, {
			bg: pal.cardSoft, line: pal.line, ink: pal.textSoft,
			font: `600 12px ui-monospace, SFMono-Regular, Menlo, monospace`,
			height: 26, padX: 10, maxW: 340,
		});
		cx += used + 8;
		if (cx > x + w - 120) break;
	}
}

function drawPanel(ctx, x, y, w, h, title, sub, rows, pal) {
	rounded(ctx, x, y, w, h, 12);
	ctx.fillStyle = pal.cardSoft;
	ctx.fill();
	ctx.strokeStyle = pal.line;
	ctx.lineWidth = 1;
	ctx.stroke();
	ctx.font = `700 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
	ctx.fillStyle = pal.text;
	ctx.fillText(title, x + 16, y + 30);
	ctx.font = `500 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
	ctx.fillStyle = pal.textFaint;
	ctx.textAlign = "right";
	ctx.fillText(sub, x + w - 16, y + 30);
	ctx.textAlign = "left";
	ctx.strokeStyle = pal.line;
	ctx.beginPath();
	ctx.moveTo(x + 1, y + 44);
	ctx.lineTo(x + w - 1, y + 44);
	ctx.stroke();

	const rowH = 38;
	rows.forEach((r, i) => {
		const ry = y + 44 + i * rowH;
		if (i > 0) {
			ctx.strokeStyle = pal.line;
			ctx.beginPath();
			ctx.moveTo(x + 1, ry);
			ctx.lineTo(x + w - 1, ry);
			ctx.stroke();
		}
		ctx.font = `600 12.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
		ctx.fillStyle = pal.textFaint;
		ctx.fillText(r.label, x + 16, ry + 24);
		ctx.font = `700 13px ui-monospace, SFMono-Regular, Menlo, monospace`;
		ctx.fillStyle = r.value ? pal.text : pal.textFaint;
		ctx.fillText(fit(ctx, r.value || "-", w - 130), x + 94, ry + 24);
	});
}

export function renderRealAddressSnapshot({ data, history = [], maskIp = true } = {}) {
	const isEn = getLang() === "en";
	const pal = palette();
	const scale = 2;
	const W = 1200;
	const pad = 28;
	const innerW = W - pad * 2;
	const histRows = Math.min(history.length, 8);
	const mainH = 180 + 82 + 340;
	const histH = histRows ? 96 + histRows * 38 + 16 : 64;
	const H = pad + mainH + 14 + histH + 46;

	const canvas = document.createElement("canvas");
	canvas.width = W * scale;
	canvas.height = H * scale;
	const ctx = canvas.getContext("2d");
	ctx.scale(scale, scale);
	ctx.fillStyle = pal.bg;
	ctx.fillRect(0, 0, W, H);

	// 主卡：头部 + 元信息 + 两栏结果
	drawCardShell(ctx, pad, pad, innerW, mainH, pal.olive, pal);
	drawHeader(ctx, pad, pad, innerW, pal, isEn, data);
	drawMeta(ctx, pad, pad + 92, innerW, pal, isEn, data);

	const panelY = pad + 180;
	const panelH = 326;
	const gap = 16;
	const colW = (innerW - gap) / 2;
	const profile = data?.profile || {};
	const address = data?.address || {};
	const idRows = [
		{ label: isEn ? "Last Name" : "姓", value: profile.lastName || "" },
		{ label: isEn ? "First Name" : "名", value: profile.firstName || "" },
		{ label: isEn ? "Phone" : "电话", value: profile.phone || "" },
		{ label: "SSN", value: profile.ssn || "" },
		{ label: isEn ? "Email" : "邮箱", value: profile.email || "" },
	];
	const addrRows = [
		{ label: isEn ? "Street" : "街道", value: address.road || "" },
		{ label: isEn ? "City" : "城市", value: address.city || "" },
		{ label: isEn ? "State" : "州/省", value: address.state || "" },
		{ label: isEn ? "Postal" : "邮编", value: address.postcode || "" },
		{ label: isEn ? "Country" : "国家", value: address.country || "" },
	];
	drawPanel(ctx, pad + 18, panelY, colW, panelH, isEn ? "Identity Profile" : "身份资料", "randomuser.me", idRows, pal);
	drawPanel(ctx, pad + 18 + colW + gap, panelY, colW, panelH, isEn ? "Real Address" : "真实地址", "nominatim", addrRows, pal);

	// 历史记录卡
	const histY = pad + mainH + 14;
	const histH = histRows ? 96 + histRows * 38 + 16 : 64;
	drawCardShell(ctx, pad, histY, innerW, histH, pal.terra, pal);
	ctx.fillStyle = pal.blue;
	ctx.beginPath();
	ctx.arc(pad + 30, histY + 42, 6, 0, Math.PI * 2);
	ctx.fill();
	ctx.font = `800 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
	ctx.fillStyle = pal.text;
	ctx.fillText(isEn ? "History" : "历史记录", pad + 48, histY + 49);
	ctx.font = `500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
	ctx.fillStyle = pal.textFaint;
	ctx.fillText(isEn ? "Recent 20 generated records (local)" : "最近 20 条生成记录（本地保存）", pad + 48, histY + 70);
	if (!histRows) {
		ctx.font = `600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
		ctx.fillStyle = pal.textFaint;
		ctx.fillText(isEn ? "No generated records yet" : "当前没有任何生成的信息", pad + 18, histY + 118);
	} else {
		history.slice(0, histRows).forEach((item, i) => {
			const ry = histY + 88 + i * 38;
			rounded(ctx, pad + 18, ry, innerW - 36, 32, 8);
			ctx.fillStyle = i === 0 ? pal.oliveSoft : pal.cardSoft;
			ctx.fill();
			ctx.strokeStyle = i === 0 ? pal.oliveLine : pal.line;
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.font = `700 12px ui-monospace, SFMono-Regular, Menlo, monospace`;
			ctx.fillStyle = pal.text;
			const target = maskIp ? maskIpForCard(item.target || "", true) : (item.target || "-");
			ctx.fillText(fit(ctx, target, 220), pad + 30, ry + 21);
			ctx.font = `600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
			ctx.fillStyle = pal.textSoft;
			ctx.fillText(
				fit(ctx, `${item.profile?.fullName || ""}  ${item.address?.line || ""}`, innerW - 360),
				pad + 260,
				ry + 21,
			);
			ctx.font = `500 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
			ctx.fillStyle = pal.textFaint;
			ctx.textAlign = "right";
			ctx.fillText(new Date(item.generatedAt || Date.now()).toLocaleString(), pad + innerW - 30, ry + 21);
			ctx.textAlign = "left";
		});
	}

	// 底部水印（含域名与版本）
	ctx.font = `500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
	ctx.fillStyle = pal.textFaint;
	ctx.textAlign = "center";
	ctx.fillText(
		`叮当 × IP Test · ${location.host} · ${APP_VERSION} · ${new Date().toLocaleString()}`,
		W / 2,
		H - 22,
	);
	ctx.textAlign = "left";
	return canvas.toDataURL("image/png");
}
