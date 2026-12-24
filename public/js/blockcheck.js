/**
 * IP 墙了没：调用 /api/blockcheck（后端代理 ping.pe 中国节点 + 全球节点探测），
 * 用本站的 lookup-result / lookup-grid / data-table / status-chip 样式渲染结果。
 * 支持 ping / ping6 / chart / chart6 / tcp / tcp6 / port / mtr / mtr6 / dig / bgp。
 */

import { getLang, t } from "./i18n.js?v=1235028d12";
import { formatNodeLocation, formatNodeProvider } from "./node-locale.js?v=1235028d12";
import { escapeHtml, fetchWithTimeout, showToast } from "./utils.js?v=1235028d12";

const CITY_ZH = {
  Chengdu: "成都",
  Chongqing: "重庆",
  Guangzhou: "广州",
  Nanjing: "南京",
  Jiangsu: "江苏",
  Lishui: "丽水",
  Qingdao: "青岛",
  Shanghai: "上海",
};

const PROVIDER_ZH = {
  Tencent: "腾讯云",
  Aliyun: "阿里云",
  "China Telecom": "中国电信",
  "China Unicom": "中国联通",
  "China Mobile": "中国移动",
};

const SETTINGS_KEY = "ip-test-block-settings";
const DEFAULT_SETTINGS = { interval: 5, dense: false, auto: true };
const MTR_POLL_MS = 3000;
const MTR_MAX_MS = 90000;

let bound = false;
let running = false;
let lastResult = null;
let lastRunRaw = "";
let settings = loadSettings();
let autoTimer = null;
let mtrState = null;
const mtrInlineOpen = new Set();
let mtrInlineKey = "";
let mtrInlineSeq = 0;
let chartHistory = { key: "", seen: null, byNode: new Map() };
let liveState = null;
const MAX_LIVE_SAMPLES = 400;
let chartDisplaySamples = new Map();
let chartDisplayNodes = new Map();
let chartDisplayItems = new Map();
let chartHoverPos = null;
let lastChartRenderAt = 0;

function isEn() {
  return getLang() === "en";
}

function clampInterval(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.interval;
  return Math.min(60, Math.max(2, Math.round(n)));
}

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        interval: clampInterval(raw.interval),
        dense: Boolean(raw.dense),
        auto: raw.auto !== false,
      };
    }
  } catch {
    // 忽略存储异常
  }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 忽略存储异常
  }
}

function syncSettingsInputs() {
  const interval = document.getElementById("block-interval");
  if (interval) interval.value = String(settings.interval);
  const dense = document.getElementById("block-dense-mode");
  if (dense) dense.checked = Boolean(settings.dense);
  const auto = document.getElementById("block-auto-refresh");
  if (auto) auto.checked = Boolean(settings.auto);
  const autoResult = document.getElementById("block-auto-toggle");
  if (autoResult) autoResult.checked = Boolean(settings.auto);
}

function locationLabel(location, en) {
  return formatNodeLocation(location, en);
}

function providerLabel(provider, en) {
  return formatNodeProvider(provider, en);
}

function kvHtml(key, value) {
  return `<div class="lookup-kv"><span class="lookup-k">${escapeHtml(key)}</span><span class="lookup-v mono">${escapeHtml(value)}</span></div>`;
}

const VERDICT_MARKS = {
  blocked: { zh: "墙", en: "B" },
  partial: { zh: "!", en: "!" },
  clean: { zh: "✓", en: "✓" },
  unreachable: { zh: "?", en: "?" },
  unknown: { zh: "?", en: "?" },
};

function verdictMeta(verdict, en = false, mode = "ping") {
  if (mode === "dns") {
    return {
      cls: "neutral",
      mark: "D",
      label: t("blockVerdictDns"),
      desc: t("blockVerdictDnsDesc"),
    };
  }
  const pingMap = {
    blocked: ["danger", "blockVerdictBlocked", "blockVerdictBlockedDesc"],
    partial: ["warn", "blockVerdictPartial", "blockVerdictPartialDesc"],
    clean: ["good", "blockVerdictClean", "blockVerdictCleanDesc"],
    unreachable: ["neutral", "blockVerdictUnreachable", "blockVerdictUnreachableDesc"],
    unknown: ["neutral", "blockVerdictUnknown", "blockVerdictUnknownDesc"],
  };
  const tcpMap = {
    blocked: ["danger", "blockVerdictTcpBlocked", "blockVerdictTcpBlockedDesc"],
    partial: ["warn", "blockVerdictTcpPartial", "blockVerdictTcpPartialDesc"],
    clean: ["good", "blockVerdictTcpOpen", "blockVerdictTcpOpenDesc"],
    unreachable: ["neutral", "blockVerdictTcpUnreachable", "blockVerdictTcpUnreachableDesc"],
    unknown: ["neutral", "blockVerdictTcpUnknown", "blockVerdictTcpUnknownDesc"],
  };
  const map = mode === "tcp" ? tcpMap : pingMap;
  const [cls, labelKey, descKey] = map[verdict] || map.unknown;
  let mark = (VERDICT_MARKS[verdict] || VERDICT_MARKS.unknown)[en ? "en" : "zh"];
  if (mode === "tcp") {
    if (verdict === "blocked") mark = en ? "X" : "×";
    else if (verdict === "clean") mark = "✓";
    else if (verdict === "partial") mark = "!";
    else mark = "?";
  }
  return {
    cls,
    mark,
    label: t(labelKey),
    desc: t(descKey),
  };
}

function msText(value) {
  return typeof value === "number" ? String(value) : "-";
}

function metricCellStyle(bg, color = "#f5fff5") {
  return bg ? ` style="background-color:${bg};color:${color}"` : "";
}

function latencyBgStyle(value, timeout = false, force = false) {
  if (typeof value !== "number") {
    if (timeout) return metricCellStyle("rgb(100,0,0)");
    return force ? metricCellStyle("rgb(0,0,0)") : "";
  }
  // 原站规则：0 ms 返回 (0,0,0)，有样本时该列始终铺底色（深色主题下即黑/深绿）
  const r =
    value === 0 ? 0 : Math.max(0, Math.min(100, Math.round((value - 180) / 2)));
  const g =
    value === 0
      ? 0
      : Math.max(0, Math.min(40, Math.round(40 - 0.000005 * Math.pow(value, 3))));
  return metricCellStyle(`rgb(${r},${g},0)`);
}

function stdevBgStyle(value, force = false) {
  if (typeof value !== "number") {
    return force ? metricCellStyle("rgb(0,0,0)") : "";
  }
  // 原站 getRGBstdev：0~5 分位为 (0,0,0)，不是留白
  const r = Math.max(0, Math.min(100, Math.round((value - 5) * 4)));
  return metricCellStyle(`rgb(${r},0,0)`);
}

function lossBgStyle(value, force = false) {
  if (typeof value !== "number") {
    return force ? metricCellStyle("rgb(0,0,0)") : "";
  }
  // 原站规则：<11 归零后也会铺 rgba(0,0,0,1)
  let r = Math.round(Math.pow(value, 1.6) + 10);
  if (r < 11) r = 0;
  if (r > 160) r = 160;
  return metricCellStyle(`rgb(${r},0,0)`);
}

function sampleValue(sample) {
  if (typeof sample === "number") return sample;
  if (sample && typeof sample === "object" && typeof sample.v === "number") return sample.v;
  return null;
}

function sampleTimeValue(sample) {
  if (sample && typeof sample === "object" && typeof sample.t === "number") return sample.t;
  return 0;
}

function sampleIsTimeout(sample) {
  if (sample === null) return true;
  if (sample && typeof sample === "object" && sample.v === null) return true;
  return false;
}

function chartBarSpec(sample, plotH) {
  const timeout = sampleIsTimeout(sample);
  const raw = sampleValue(sample);
  const value = timeout ? 600 : Math.max(0, Math.min(600, raw == null ? 0 : raw));
  const h = timeout ? plotH : Math.max(1, Math.floor(Math.sqrt(value / 600) * plotH));
  const tone = timeout
    ? "bad"
    : value > 450
      ? "warn"
      : value > 350
        ? "mid"
        : "good";
  return { h, tone, timeout, value: timeout ? null : value };
}

function beijingDateParts(ts) {
  if (!ts) return null;
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  if (Number.isNaN(d.getTime())) return null;
  const p2 = (n) => String(n).padStart(2, "0");
  return {
    year: d.getUTCFullYear(),
    month: p2(d.getUTCMonth() + 1),
    day: p2(d.getUTCDate()),
    hour: p2(d.getUTCHours()),
    minute: p2(d.getUTCMinutes()),
    second: p2(d.getUTCSeconds()),
  };
}

function formatAxisTime(ts) {
  const p = beijingDateParts(ts);
  return p ? `${p.hour}:${p.minute}` : "";
}

function buildSparkTimeline(nodes, maxSlots) {
  const times = new Set();
  let hasTimes = false;
  let maxLen = 0;
  for (const node of nodes) {
    const samples = Array.isArray(node.samples) ? node.samples : [];
    maxLen = Math.max(maxLen, samples.length);
    for (const sample of samples) {
      if (sample && typeof sample === "object" && typeof sample.t === "number") {
        hasTimes = true;
        times.add(sample.t);
      }
    }
  }
  if (hasTimes) {
    const sorted = [...times].sort((a, b) => a - b).slice(-maxSlots);
    return {
      hasTimes: true,
      map: new Map(sorted.map((t, idx) => [t, idx])),
      times: sorted,
      count: sorted.length,
    };
  }
  return { hasTimes: false, map: null, times: [], count: Math.min(maxLen, maxSlots) };
}

function sparkAxisSvg(waveData, step) {
  if (!waveData.hasTimes || !waveData.times.length) return "";
  let marks = "";
  let lastX = -Infinity;
  waveData.times.forEach((ts, idx) => {
    const x = idx * step;
    if (idx !== 0 && x - lastX <= 55) return;
    lastX = x;
    const label = formatAxisTime(ts);
    if (!label) return;
    marks += `<path d="M${x.toFixed(1)} 0V6H${(x + 6).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="0.8"/><text x="${(x + 7).toFixed(1)}" y="10" fill="currentColor" font-size="9" font-family="Tahoma,Arial,sans-serif">${escapeHtml(label)}</text>`;
  });
  if (!marks) return "";
  return `<svg class="block-spark-axis-svg" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>`;
}

function chartAxisSvg(waveData) {
  if (!waveData.hasTimes || !waveData.times.length) return "";
  let marks = "";
  let lastX = -Infinity;
  waveData.times.forEach((ts, idx) => {
    const x = idx;
    if (idx !== 0 && x - lastX <= 55) return;
    lastX = x;
    const label = formatAxisTime(ts);
    if (!label) return;
    marks += `<path d="M${x.toFixed(1)} 0V6H${(x + 6).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="0.8"/><text x="${(x + 7).toFixed(1)}" y="11" fill="currentColor" font-size="9" font-family="Tahoma,Arial,sans-serif">${escapeHtml(label)}</text>`;
  });
  if (!marks) return "";
  return `<svg class="block-chart-axis-svg" viewBox="0 0 700 20" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>`;
}

function sparklineView(samples, nodeId, dense = false, waveData = null) {
  const step = dense ? 1 : 2;
  const maxSlots = dense ? 200 : 100;
  const list = Array.isArray(samples) ? samples : [];
  const timeline = waveData || buildSparkTimeline([{ samples: list }], maxSlots);
  const items = [];
  if (!list.length || !timeline.count) return { svg: `<span class="block-spark-empty">-</span>`, items };
  const plotH = 20;
  let bars = "";
  const offset = timeline.hasTimes ? 0 : Math.max(0, list.length - timeline.count);
  list.forEach((sample, i) => {
    if (!sampleIsTimeout(sample) && sampleValue(sample) === null) return;
    let slot;
    if (timeline.hasTimes) {
      const ts = sampleTimeValue(sample);
      if (!ts) return;
      slot = timeline.map.get(ts);
    } else {
      slot = i - offset;
    }
    if (slot == null || slot < 0 || slot >= timeline.count) return;
    const spec = chartBarSpec(sample, plotH);
    const y = 20 - spec.h;
    const x = slot * step;
    bars += `<rect class="chart-bar-${spec.tone}" x="${x.toFixed(1)}" y="${y.toFixed(2)}" width="${step}" height="${spec.h.toFixed(2)}"/>`;
    items.push({
      x: x + step / 2,
      v: spec.value,
      timeout: spec.timeout,
      ts: sampleTimeValue(sample),
      idx: slot,
      sample,
    });
  });
  if (!bars) return { svg: `<span class="block-spark-empty">-</span>`, items: [] };
  return {
    svg: `<svg class="block-spark" data-chart-node="${escapeHtml(nodeId || "")}" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`,
    items,
  };
}

function buildChartWaveData(nodes, history) {
  const times = new Set();
  let hasTimes = false;
  let maxLen = 0;
  for (const node of nodes) {
    const samples = history.get(node.id) || (Array.isArray(node.samples) ? node.samples : []);
    maxLen = Math.max(maxLen, samples.length);
    for (const sample of samples) {
      if (sample && typeof sample === "object" && typeof sample.t === "number") {
        hasTimes = true;
        times.add(sample.t);
      }
    }
  }
  if (hasTimes) {
    const sorted = [...times].sort((a, b) => a - b);
    const kept = sorted.slice(-700);
    const map = new Map(kept.map((t, idx) => [t, idx]));
    return { hasTimes: true, map, times: kept, count: kept.length };
  }
  return { hasTimes: false, map: null, times: [], count: Math.min(maxLen, 700) };
}

function chartBarsSvg(samples, nodeId, waveData) {
  const list = Array.isArray(samples) ? samples : [];
  const items = [];
  if (!list.length || !waveData.count) {
    return { svg: `<span class="block-chart-empty">-</span>`, items };
  }
  let bars = "";
  const offset = waveData.hasTimes ? 0 : Math.max(0, list.length - waveData.count);
  for (let i = 0; i < list.length; i += 1) {
    const sample = list[i];
    let waveIdx;
    if (waveData.hasTimes) {
      const ts = sampleTimeValue(sample);
      if (!ts) continue;
      waveIdx = waveData.map.get(ts);
    } else {
      waveIdx = i - offset;
    }
    if (waveIdx == null || waveIdx < 0 || waveIdx >= waveData.count) continue;
    if (!sampleIsTimeout(sample) && sampleValue(sample) === null) continue;
    const spec = chartBarSpec(sample, 24);
    const x = waveIdx;
    const y = 27 - spec.h;
    bars += `<rect class="chart-bar-${spec.tone}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="1" height="${spec.h.toFixed(2)}"/>`;
    items.push({
      x: x + 0.5,
      v: spec.value,
      timeout: spec.timeout,
      ts: sampleTimeValue(sample),
      idx: waveIdx,
      sample,
    });
  }
  if (!bars) return { svg: `<span class="block-chart-empty">-</span>`, items };
  return {
    svg: `<svg class="block-chart-svg" data-chart-node="${escapeHtml(nodeId)}" viewBox="0 0 700 28" preserveAspectRatio="none" aria-hidden="true">${bars}<line class="chart-baseline" x1="0" y1="27.5" x2="700" y2="27.5"/></svg>`,
    items,
  };
}

function chartHistoryKey(data) {
  return `${String(data.resolved || data.target || "").toLowerCase()}|${data.command || "chart"}`;
}

function mergeChartHistory(data) {
  const key = chartHistoryKey(data);
  if (chartHistory.key !== key) {
    chartHistory = { key, seen: null, byNode: new Map() };
  }
  if (chartHistory.seen === data) return chartHistory.byNode;
  chartHistory.seen = data;
  const all = [...(data.global?.nodes || []), ...(data.cn?.nodes || [])];
  for (const node of all) {
    const arr = chartHistory.byNode.get(node.id) || [];
    const incoming = Array.isArray(node.samples) ? node.samples : [];
    for (const sample of incoming) {
      if (sample === null || typeof sample === "number") {
        arr.push(sample);
        if (arr.length > 400) arr.shift();
      }
    }
    chartHistory.byNode.set(node.id, arr);
  }
  return chartHistory.byNode;
}

function chartTableHtml(nodes, history) {
  const en = isEn();
  const waveData = buildChartWaveData(nodes, history);
  chartDisplayItems = new Map();
  const rows = nodes
    .map((node) => {
      const samples = history.get(node.id) || (Array.isArray(node.samples) ? node.samples : []);
      const { svg, items } = chartBarsSvg(samples, node.id, waveData);
      chartDisplayItems.set(node.id, items);
      return `<tr>
    <td>
      <strong>${escapeHtml(locationLabel(node.location, en))}</strong>
    </td>
    <td>${escapeHtml(providerLabel(node.provider, en))}</td>
    <td class="block-chart-cell">${svg}</td>
  </tr>`;
    })
    .join("");
  const axisRow = `<tr class="block-chart-axis-row"><td colspan="2"></td><td class="block-chart-axis-cell">${chartAxisSvg(waveData)}</td></tr>`;
  const noRows = `<tr><td colspan="3" class="card-subtitle">${escapeHtml(t("blockStatusUnknown"))}</td></tr>`;
  return `<div class="table-scroll block-detail-scroll">
    <table class="data-table block-detail-table block-chart-table">
      <thead>
        <tr>
          <th>${escapeHtml(t("blockTableNode"))}</th>
          <th>${escapeHtml(t("blockTableProvider"))}</th>
          <th>${escapeHtml(t("blockTableChart"))}</th>
        </tr>
      </thead>
      <tbody>${rows || noRows}${axisRow}</tbody>
    </table>
  </div>`;
}

function findChartSample(svg, clientX) {
  const id = svg.getAttribute("data-chart-node") || "";
  const items = chartDisplayItems.get(id) || [];
  if (!items.length) return null;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return null;
  const viewW = svg.classList.contains("block-spark") ? 200 : 700;
  const viewX = ((clientX - rect.left) / rect.width) * viewW;
  let best = null;
  let bestDist = Infinity;
  for (const item of items) {
    const dist = Math.abs(item.x - viewX);
    if (dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  }
  if (!best || bestDist > 10) return null;
  return {
    ...best,
    id,
    node: chartDisplayNodes.get(id) || { id },
  };
}

function chartSampleLabel(info) {
  const en = isEn();
  const node = info.node || {};
  return [
    locationLabel(node.location || "", en),
    providerLabel(node.provider || "", en),
    info.id || "",
  ]
    .filter((x) => x && x !== "-")
    .join(" · ");
}

function chartSampleTimeText(ts) {
  const p = beijingDateParts(ts);
  if (!p) return "";
  const stamp = `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
  return isEn() ? `${stamp} Beijing Time (UTC+8)` : `${stamp} 北京时间`;
}

function chartSampleValueText(info) {
  if (info.timeout) return t("blockStatusTimeout");
  return typeof info.v === "number" ? `${info.v} ms` : "-";
}

function hideChartTooltip() {
  const tip = document.getElementById("block-chart-tooltip");
  if (tip) tip.hidden = true;
}

function showChartTooltip(info, clientX, clientY) {
  const tip = document.getElementById("block-chart-tooltip");
  if (!tip) return;
  const time = chartSampleTimeText(info.ts);
  const tone = info.timeout
    ? "danger"
    : info.v > 450
      ? "warn"
      : info.v > 350
        ? "mid"
        : "good";
  tip.innerHTML = `<div class="block-chart-tip-head">${escapeHtml(chartSampleLabel(info))}</div>
    <div class="block-chart-tip-row"><span class="mono">#${info.idx + 1}${time ? ` · ${escapeHtml(time)}` : ""}</span><strong class="block-chart-tip-val is-${tone}">${escapeHtml(chartSampleValueText(info))}</strong></div>`;
  tip.hidden = false;
  const tw = tip.offsetWidth || 210;
  const th = tip.offsetHeight || 48;
  let x = clientX + 14;
  let y = clientY - 12;
  if (x + tw > window.innerWidth - 8) x = clientX - tw - 14;
  if (y + th > window.innerHeight - 8) y = clientY - th - 10;
  if (x < 8) x = 8;
  if (y < 8) y = 8;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function refreshChartHover() {
  if (!chartHoverPos) return;
  const el = document.elementFromPoint(chartHoverPos.x, chartHoverPos.y);
  const svg =
    el instanceof Element ? el.closest(".block-chart-svg, .block-spark") : null;
  if (!svg) {
    chartHoverPos = null;
    hideChartTooltip();
    return;
  }
  const info = findChartSample(svg, chartHoverPos.x);
  if (!info) {
    chartHoverPos = null;
    hideChartTooltip();
    return;
  }
  showChartTooltip(info, chartHoverPos.x, chartHoverPos.y);
}

function copyChartSample(info) {
  if (!info) return;
  const time = chartSampleTimeText(info.ts);
  const text = `${chartSampleLabel(info)} · #${info.idx + 1}${time ? ` · ${time}` : ""} · ${chartSampleValueText(info)}`;
  copyText(text, t("blockChartSampleCopied"));
}

function inlineMtrRowHtml(node, en) {
  const id = escapeHtml(node.id || "");
  const label = [locationLabel(node.location, en), providerLabel(node.provider, en)]
    .filter((x) => x && x !== "-")
    .join(" · ");
  return `<tr class="block-mtr-inline" data-mtr-inline="${id}" hidden>
    <td colspan="11">
      <div class="block-mtr-inline-head">
        <span class="block-mtr-inline-title">${escapeHtml(t("blockMtrNodeTitle"))} · ${escapeHtml(label || node.id || "-")}</span>
        <span class="block-mtr-inline-status" data-mtr-status="${id}"></span>
        <span class="block-mtr-inline-actions">
          <button type="button" class="action-chip-btn" data-mtr-copy-node="${id}">${escapeHtml(t("blockMtrCopy"))}</button>
          <button type="button" class="action-chip-btn" data-mtr-image-node="${id}">${escapeHtml(t("blockSaveImageBtn"))}</button>
        </span>
      </div>
      <div class="block-mtr-inline-out" data-mtr-out="${id}" hidden></div>
    </td>
  </tr>`;
}

function nodeStatus(node, en) {
  const cls = node.status === "ok" ? "good" : node.status === "timeout" ? "danger" : "neutral";
  const label =
    node.status === "ok"
      ? t("blockStatusReachable")
      : node.status === "timeout"
        ? t("blockStatusTimeout")
        : t("blockStatusUnknown");
  return { cls, label };
}

function metricNodeRow(node, en, sparkSvg) {
  const loss = typeof node.lossPct === "number" ? `${node.lossPct}%` : "-";
  const sent = typeof node.sent === "number" ? String(node.sent) : "-";
  const lastRaw = node.lastRttMs;
  const avgRaw = typeof node.avgRttMs === "number" ? node.avgRttMs : node.rttMs;
  const last = msText(lastRaw);
  const avg = msText(avgRaw);
  const best = msText(node.bestRttMs);
  const worst = msText(node.worstRttMs);
  const stdev = msText(node.stdevMs);
  const hasData = node.status !== "unknown";
  return `<tr>
    <td>
      <strong>${escapeHtml(locationLabel(node.location, en))}</strong>
    </td>
    <td>${escapeHtml(providerLabel(node.provider, en))}</td>
    <td class="mono"${lossBgStyle(node.lossPct, hasData)}>${escapeHtml(loss)}</td>
    <td class="mono">${escapeHtml(sent)}</td>
    <td class="mono"${latencyBgStyle(lastRaw, node.status === "timeout", hasData)}>${escapeHtml(last)}</td>
    <td class="mono"${latencyBgStyle(avgRaw, false, hasData)}>${escapeHtml(avg)}</td>
    <td class="mono"${latencyBgStyle(node.bestRttMs, false, hasData)}>${escapeHtml(best)}</td>
    <td class="mono"${latencyBgStyle(node.worstRttMs, false, hasData)}>${escapeHtml(worst)}</td>
    <td class="mono"${stdevBgStyle(node.stdevMs, hasData)}>${escapeHtml(stdev)}</td>
    <td class="block-mtr-cell"><button type="button" class="block-mtr-btn" data-block-mtr-node="${escapeHtml(node.id || "")}" aria-expanded="false">${escapeHtml(t("blockMtrShow"))}</button></td>
    <td class="block-spark-cell">${sparkSvg}</td>
  </tr>${inlineMtrRowHtml(node, en)}`;
}

function metricTableHtml(nodes, data) {
  const en = isEn();
  const dense = Boolean(data.denseMode);
  const maxSlots = dense ? 200 : 100;
  const timeline = buildSparkTimeline(nodes, maxSlots);
  chartDisplayItems = new Map();
  chartDisplayNodes = new Map(nodes.map((node) => [node.id, node]));
  const rows = nodes
    .map((node) => {
      const view = sparklineView(node.samples, node.id, dense, timeline);
      chartDisplayItems.set(node.id, view.items);
      return metricNodeRow(node, en, view.svg);
    })
    .join("");
  const axisRow = `<tr class="block-chart-axis-row"><td colspan="10"></td><td class="block-spark-axis-cell">${sparkAxisSvg(timeline, dense ? 1 : 2)}</td></tr>`;
  const noRows = `<tr><td colspan="11" class="card-subtitle">${escapeHtml(t("blockStatusUnknown"))}</td></tr>`;
  return `<div class="table-scroll block-detail-scroll">
    <table class="data-table block-detail-table">
      <thead>
        <tr>
          <th>${escapeHtml(t("blockTableNode"))}</th>
          <th>${escapeHtml(t("blockTableProvider"))}</th>
          <th>${escapeHtml(t("blockTableLoss"))}</th>
          <th>${escapeHtml(t("blockTableSent"))}</th>
          <th>${escapeHtml(t("blockTableLast"))}</th>
          <th>${escapeHtml(t("blockTableAvg"))}</th>
          <th>${escapeHtml(t("blockTableBest"))}</th>
          <th>${escapeHtml(t("blockTableWorst"))}</th>
          <th>${escapeHtml(t("blockTableStdev"))}</th>
          <th class="block-mtr-th" id="btn-block-mtr-toggle-all" role="button" tabindex="0" aria-expanded="false">${escapeHtml(t("blockTableMtr"))}<span class="block-mtr-arrow">▾</span></th>
          <th>${escapeHtml(t("blockTableChart"))}</th>
        </tr>
      </thead>
      <tbody>${rows || noRows}${axisRow}</tbody>
    </table>
  </div>`;
}

function dnsNodeRow(node, en) {
  const { cls: statusCls, label: statusLabel } = nodeStatus(node, en);
  return `<tr>
    <td>
      <strong>${escapeHtml(locationLabel(node.location, en))}</strong>
    </td>
    <td>${escapeHtml(providerLabel(node.provider, en))}</td>
    <td><span class="status-chip ${statusCls}">${escapeHtml(statusLabel)}</span></td>
    <td><pre class="block-dns-text">${escapeHtml(node.text || "-")}</pre></td>
  </tr>`;
}

function dnsTableHtml(nodes) {
  const en = isEn();
  const rows = nodes.map((node) => dnsNodeRow(node, en)).join("");
  const noRows = `<tr><td colspan="4" class="card-subtitle">${escapeHtml(t("blockStatusUnknown"))}</td></tr>`;
  return `<div class="table-scroll block-detail-scroll">
    <table class="data-table block-detail-table block-dns-table">
      <thead>
        <tr>
          <th>${escapeHtml(t("blockTableNode"))}</th>
          <th>${escapeHtml(t("blockTableProvider"))}</th>
          <th>${escapeHtml(t("blockTableStatus"))}</th>
          <th>${escapeHtml(t("blockTableDnsResult"))}</th>
        </tr>
      </thead>
      <tbody>${rows || noRows}</tbody>
    </table>
  </div>`;
}

function globalTableHtml(data) {
  const g = data.global || {};
  const nodes = Array.isArray(g.nodes) ? g.nodes : [];
  if (!nodes.length) return `<p class="card-subtitle">${escapeHtml(t("blockGlobalEmpty"))}</p>`;
  const isDns = data.mode === "dns";
  const table = isDns ? dnsTableHtml(nodes) : metricTableHtml(nodes, data);
  const summary = `${t("blockGlobalTitle")} · ${nodes.length} ${t("blockTableNode")} · ${t("blockStatusReachable")} ${Number(g.reachable) || 0}/${Number(g.measured) || 0}`;
  return `<details class="block-global-details"><summary>${escapeHtml(summary)}</summary>${table}</details>`;
}

function contextHtml(context, data) {
  const ctx = context || {};
  if (!ctx.line) return "";
  const en = isEn();
  const parts = [];
  const targetLabel = data.resolved || data.target || ctx.target || "";
  if (ctx.recordsUrl && targetLabel) {
    parts.push(
      `<a href="${escapeHtml(ctx.recordsUrl)}" target="_blank" rel="noopener">${escapeHtml(targetLabel)}</a>`,
    );
  } else if (ctx.target) {
    parts.push(escapeHtml(ctx.target));
  }
  if (ctx.allocation) parts.push(escapeHtml(ctx.allocation));
  if (ctx.asn) {
    const asnHtml = ctx.asnUrl
      ? `<a href="${escapeHtml(ctx.asnUrl)}" target="_blank" rel="noopener">${escapeHtml(ctx.asn)}</a>`
      : escapeHtml(ctx.asn);
    parts.push(asnHtml);
  }
  if (ctx.asName) parts.push(escapeHtml(ctx.asName));
  if (ctx.country) parts.push(escapeHtml(ctx.country));
  if (ctx.tag) parts.push(`<span class="summary-tag tone-olive">${escapeHtml(ctx.tag)}</span>`);
  return `<div class="block-context card-subtitle"><span class="block-context-label">${escapeHtml(t("blockContext"))}:</span> ${parts.join(" · ")}</div>`;
}

function noteForMode(mode, chartMode = false) {
  if (mode === "dns") return t("blockNoteDns");
  if (chartMode) return t("blockNoteChart");
  if (mode === "tcp") return t("blockNoteTcp");
  return t("blockNote");
}

function evidenceText(data) {
  const en = isEn();
  const started = data.startedAt ? new Date(data.startedAt) : null;
  const pingAt = data.lastPingResultAt ? new Date(data.lastPingResultAt) : null;
  const mtrAt = data.lastMtrResultAt ? new Date(data.lastMtrResultAt) : null;
  const utc = (d) => {
    if (!d || Number.isNaN(d.getTime())) return "-";
    const p2 = (n) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
  };
  const local = (d) => {
    if (!d || Number.isNaN(d.getTime())) return "-";
    const p = beijingDateParts(d.getTime());
    if (!p) return "-";
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${en ? "Beijing Time" : "北京时间"}`;
  };
  const readiness =
    data.readiness ||
    (!data.lastPingResultAt ? "waiting_for_results" : "complete");
  if (en) {
    return [
      `Test started UTC: ${utc(started)}`,
      `Test started local: ${local(started)}`,
      `Last ping result UTC: ${utc(pingAt)}`,
      `Last ping result local: ${local(pingAt)}`,
      `Last MTR result UTC: ${utc(mtrAt)}`,
      `Snapshot readiness: ${readiness}`,
    ].join("\n");
  }
  const readinessZh =
    {
      waiting_for_results: "等待结果",
      partial: "部分完成",
      complete: "已完成",
      starting: "启动中",
      not_started: "未开始",
      failed_to_start: "启动失败",
    }[readiness] || readiness;
  return [
    `测试开始 UTC: ${utc(started)}`,
    `测试开始本地时间: ${local(started)}`,
    `最近 ping 结果 UTC: ${utc(pingAt)}`,
    `最近 ping 结果本地时间: ${local(pingAt)}`,
    `最近 MTR 结果 UTC: ${utc(mtrAt)}`,
    `快照就绪状态: ${readinessZh}`,
  ].join("\n");
}

function renderBlockResult(data) {
  const box = document.getElementById("block-result");
  if (!box || !data) return;
  lastResult = data;
  const en = isEn();
  const cn = data.cn || {};
  const global = data.global || {};
  const cnNodes = Array.isArray(cn.nodes) ? cn.nodes : [];
  const globalNodes = Array.isArray(global.nodes) ? global.nodes : [];
  const allNodes = [...globalNodes, ...cnNodes];
  const mode = data.mode || "ping";
  const isDns = mode === "dns";
  const isTcp = mode === "tcp";
  const command = data.command || "ping";
  const isChart = /^chart/i.test(command) && !isDns;
  if (!isChart) {
    chartDisplaySamples = new Map();
    chartDisplayNodes = new Map();
  }

  const verdict = verdictMeta(data.verdict, en, mode);
  const cnReach = Number(cn.reachable) || 0;
  const cnTimeout = Number(cn.timeout) || 0;
  const cnTotal = Number(cn.total) || 0;
  const globalReach = Number(global.reachable) || 0;
  const globalTimeout = Number(global.timeout) || 0;
  const globalTotal = Number(global.total) || 0;
  const medianRtt =
    typeof global.medianRttMs === "number" ? `${global.medianRttMs} ms` : "-";
  const elapsed =
    typeof data.elapsedMs === "number" ? `${(data.elapsedMs / 1000).toFixed(1)} s` : "-";
  const checkedAt = data.checkedAt
    ? new Date(data.checkedAt).toLocaleTimeString(en ? "en-US" : "zh-CN", { hour12: false })
    : "-";

  const resolvedTag =
    data.resolved && data.resolved !== data.target
      ? `<span class="summary-tag tone-olive">${escapeHtml(t("blockResolved"))} ${escapeHtml(data.resolved)}</span>`
      : "";
  const versionTag = data.version
    ? `<span class="summary-tag tone-blue">${escapeHtml(data.version)}</span>`
    : "";
  const commandTag = `<span class="summary-tag tone-blue">${escapeHtml(command)}</span>`;
  const portTag =
    typeof data.port === "number"
      ? `<span class="summary-tag tone-olive">port ${escapeHtml(String(data.port))}</span>`
      : "";
  const intervalTag = `<span class="summary-tag tone-olive">interval ${escapeHtml(String(data.intervalS ?? settings.interval))}s</span>`;
  const denseTag = `<span class="summary-tag tone-olive">dense mode: ${data.denseMode ? "yes" : "no"}</span>`;

  const displayTarget = isTcp && data.port ? `${data.target}:${data.port}` : data.target || "-";
  let tableHtml;
  let subsectionTitle;
  if (isDns) {
    tableHtml = dnsTableHtml(allNodes);
    subsectionTitle = t("blockAllDnsTableTitle");
  } else if (isChart) {
    const hist = data.live
      ? new Map(allNodes.map((node) => [node.id, Array.isArray(node.samples) ? node.samples : []]))
      : mergeChartHistory(data);
    chartDisplaySamples = hist;
    chartDisplayNodes = new Map(allNodes.map((node) => [node.id, node]));
    tableHtml = chartTableHtml(allNodes, hist);
    subsectionTitle = t("blockChartTableTitle");
  } else {
    tableHtml = metricTableHtml(allNodes, data);
    subsectionTitle = t("blockAllNodesTitle");
  }
  const totalAll = allNodes.length;
  const reachAll = cnReach + globalReach;
  const descText = isDns
    ? `${t("blockVerdictDnsDesc")} ${data.dns?.type ? `(${data.dns.type} @ ${data.dns.nameserver})` : ""}`.trim()
    : verdict.desc;

  // 新结果若换了目标，旧的 MTR 面板关闭，避免张冠李戴
  if (mtrState && mtrState.session) {
    const mtrTarget = data.resolved || data.target || "";
    if (mtrState.targetKey && !mtrState.targetKey.startsWith(mtrTarget + "|")) {
      stopMtrSession({ hide: true });
    }
  }

  const prevScrollLefts = [...box.querySelectorAll(".table-scroll")].map(
    (el) => el.scrollLeft,
  );
  box.hidden = false;
  box.className = "lookup-result";
  box.innerHTML = `
    <div class="lookup-result-head">
      <div>
        <div class="block-ip-line">
          <span class="lookup-ip-big block-ip-copy" data-copy-value="${escapeHtml(displayTarget)}" role="button" tabindex="0" title="${escapeHtml(t("clickCopy"))}">${escapeHtml(displayTarget)}</span>
          <span class="block-verdict-badge is-${verdict.cls}" title="${escapeHtml(verdict.desc)}">
            <span class="block-verdict-mark">${escapeHtml(verdict.mark)}</span>
            <span>${escapeHtml(verdict.label)}</span>
          </span>
        </div>
        <div class="hero-badges" style="margin-top:8px">
          ${commandTag}
          ${versionTag}
          ${portTag}
          ${resolvedTag}
          ${intervalTag}
          ${denseTag}
        </div>
        ${contextHtml(data.context, data)}
      </div>
      <div class="lookup-head-actions">
        <button type="button" id="btn-block-refresh" class="action-chip-btn">${escapeHtml(t("blockRefreshBtn"))}</button>
        <button type="button" id="btn-block-share" class="action-chip-btn">${escapeHtml(t("blockShareBtn"))}</button>
        <button type="button" id="btn-block-snapshot" class="action-chip-btn">${escapeHtml(t("blockSnapshotBtn"))}</button>
        <button type="button" id="btn-block-save-image" class="action-chip-btn">${escapeHtml(t("blockSaveImageBtn"))}</button>
        <div class="card-subtitle">${escapeHtml(t("blockCheckedAt"))} <span class="mono">${escapeHtml(checkedAt)}</span></div>
      </div>
    </div>
    <p class="card-subtitle" style="line-height:1.75;margin:0 0 12px">${escapeHtml(descText)}</p>
    <div class="lookup-grid">
      ${kvHtml(t("blockStatCnReach"), `${cnReach}/${cnTotal}`)}
      ${kvHtml(t("blockStatCnTimeout"), `${cnTimeout}/${cnTotal}`)}
      ${kvHtml(t("blockStatGlobalReach"), `${globalReach}/${globalTotal}`)}
      ${kvHtml(t("blockStatGlobalTimeout"), `${globalTimeout}/${globalTotal}`)}
      ${kvHtml(t("blockStatMedianRtt"), isDns ? "-" : medianRtt)}
      ${kvHtml(t("blockStatElapsed"), elapsed)}
    </div>
    <div class="intel-subsection">
      <div class="intel-subhead">
        <span class="intel-subtitle">${escapeHtml(subsectionTitle)}</span>
        <span class="status-chip ${reachAll === 0 && globalTimeout + cnTimeout > 0 ? "danger" : "neutral"}">${escapeHtml(`${reachAll}/${totalAll}`)}</span>
      </div>
      ${tableHtml}
    </div>
    <pre class="block-evidence" style="margin-top:0;border-top:0;border-radius:0 0 4px 4px">${escapeHtml(evidenceText(data))}</pre>
    <p class="card-subtitle" style="line-height:1.8;margin-top:12px">${escapeHtml(noteForMode(mode, isChart))}</p>
  `;
  if (!isDns && !isChart) {
    applyMtrInlineToDom();
    if (data.mtrStream) {
      adoptMtrStream(data);
    } else if ((!data.live || data.liveInitial) && mtrState?.inline) {
      stopMtrSession({ hide: false, clearInline: false });
    }
  } else {
    mtrInlineOpen.clear();
    mtrInlineKey = "";
    mtrInlineSeq += 1;
    if (mtrState?.inline) stopMtrSession({ hide: true, clearInline: false });
  }
  if (prevScrollLefts.length) {
    const scrollers = [...box.querySelectorAll(".table-scroll")];
    scrollers.forEach((el, idx) => {
      if (typeof prevScrollLefts[idx] === "number") el.scrollLeft = prevScrollLefts[idx];
    });
  }
  lastChartRenderAt = Date.now();
  refreshChartHover();
}

function renderMtrCommandResult(data) {
  const box = document.getElementById("block-result");
  if (!box) return;
  const en = isEn();
  const checkedAt = data.checkedAt
    ? new Date(data.checkedAt).toLocaleTimeString(en ? "en-US" : "zh-CN", { hour12: false })
    : "-";
  const resolvedTag =
    data.resolved && data.resolved !== data.target
      ? `<span class="summary-tag tone-olive">${escapeHtml(t("blockResolved"))} ${escapeHtml(data.resolved)}</span>`
      : "";
  const prevScrollLefts = [...box.querySelectorAll(".table-scroll")].map(
    (el) => el.scrollLeft,
  );
  box.hidden = false;
  box.className = "lookup-result";
  box.innerHTML = `
    <div class="lookup-result-head">
      <div>
        <div class="block-ip-line">
          <span class="lookup-ip-big block-ip-copy" data-copy-value="${escapeHtml(data.target || "-")}" role="button" tabindex="0" title="${escapeHtml(t("clickCopy"))}">${escapeHtml(data.target || "-")}</span>
          <span class="block-verdict-badge is-neutral">
            <span class="block-verdict-mark">M</span>
            <span>${escapeHtml(t("blockMtrBadge"))}</span>
          </span>
        </div>
        <div class="hero-badges" style="margin-top:8px">
          <span class="summary-tag tone-blue">${escapeHtml(data.command || "mtr")}</span>
          ${data.version ? `<span class="summary-tag tone-blue">${escapeHtml(data.version)}</span>` : ""}
          ${resolvedTag}
        </div>
        ${contextHtml(data.context, data)}
      </div>
      <div class="lookup-head-actions">
        <div class="card-subtitle">${escapeHtml(t("blockCheckedAt"))} <span class="mono">${escapeHtml(checkedAt)}</span></div>
      </div>
    </div>
    <p class="card-subtitle" style="line-height:1.75;margin:0">${escapeHtml(t("blockMtrModeDesc"))}</p>
  `;
}

/* -------------------------------------------------------------------------- */
/* 帮助 / 设置 / 分享 / 快照                                                    */
/* -------------------------------------------------------------------------- */

function applySetCommand(raw) {
  const m = String(raw || "").trim().match(/^set\s+(.+)$/i);
  if (!m) return false;
  const parts = m[1].trim().split(/\s+/);
  const next = { ...settings };
  for (const part of parts) {
    const kv = part.match(/^([A-Za-z_]+)=(\d+)$/);
    if (!kv) {
      showToast(t("blockSettingsInvalid"));
      return true;
    }
    const key = kv[1].toLowerCase();
    const value = Number(kv[2]);
    if (key === "interval") {
      if (!Number.isFinite(value) || value < 2 || value > 60) {
        showToast(t("blockSettingsInvalid"));
        return true;
      }
      next.interval = value;
    } else if (key === "dense_mode") {
      if (value !== 0 && value !== 1) {
        showToast(t("blockSettingsInvalid"));
        return true;
      }
      next.dense = value === 1;
    } else {
      showToast(t("blockUnsupportedCommand"));
      return true;
    }
  }
  settings = next;
  saveSettings();
  syncSettingsInputs();
  if (lastRunRaw) {
    syncUrl(lastRunRaw);
    const input = document.getElementById("block-input");
    if (input) input.value = lastRunRaw;
    setTimeout(() => {
      void runBlockcheckCurrent(false);
    }, 0);
  } else if (lastResult) {
    rerenderBlockcheck();
  }
  showToast(t("blockSettingsSaved"));
  return true;
}

function buildShareUrl(raw) {
  const params = new URLSearchParams();
  params.set("target", raw);
  params.set("interval", String(settings.interval));
  params.set("dense", settings.dense ? "1" : "0");
  return `${window.location.origin}${window.location.pathname}#/gfw?${params.toString()}`;
}

function syncUrl(raw) {
  try {
    window.history.replaceState(null, "", buildShareUrl(raw));
  } catch {
    // 忽略 history 异常
  }
}

async function copyText(text, okMsg) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    showToast(okMsg);
    return true;
  } catch {
    showToast(t("blockCopyFailed"));
    return false;
  }
}

async function copyShareLink() {
  const input = document.getElementById("block-input");
  const raw = lastRunRaw || (input ? input.value.trim() : "");
  if (!raw) return;
  await copyText(buildShareUrl(raw), t("blockLinkCopied"));
}

async function downloadBlockSnapshot() {
  const box = document.getElementById("block-result");
  if (!box || !lastResult) return;
  const clone = document.documentElement.cloneNode(true);

  // 同步当前 input / checkbox / select 的值（cloneNode 不带实时 value）
  const origControls = [...document.querySelectorAll("input, textarea, select")];
  const cloneControls = [...clone.querySelectorAll("input, textarea, select")];
  origControls.forEach((orig, idx) => {
    const dup = cloneControls[idx];
    if (!dup) return;
    if (orig.tagName === "INPUT") {
      const type = (orig.getAttribute("type") || "text").toLowerCase();
      if (type === "checkbox" || type === "radio") {
        if (orig.checked) dup.setAttribute("checked", "");
        else dup.removeAttribute("checked");
      } else {
        dup.setAttribute("value", orig.value == null ? "" : orig.value);
      }
    } else if (orig.tagName === "TEXTAREA") {
      dup.textContent = orig.value || "";
    } else if (orig.tagName === "SELECT") {
      [...orig.options].forEach((opt, optIdx) => {
        const dupOpt = dup.options[optIdx];
        if (!dupOpt) return;
        if (opt.selected) dupOpt.setAttribute("selected", "");
        else dupOpt.removeAttribute("selected");
      });
    }
  });

  // 内联当前页面用到的外部样式表，离线/单独打开也能保持原样
  const origStyles = [...document.querySelectorAll('link[rel~="stylesheet"]')];
  const cloneStyles = [...clone.querySelectorAll('link[rel~="stylesheet"]')];
  await Promise.all(
    cloneStyles.map(async (linkEl, idx) => {
      const orig = origStyles[idx];
      if (!orig) {
        linkEl.remove();
        return;
      }
      let css = "";
      try {
        const res = await fetch(orig.href, { cache: "force-cache" });
        if (res.ok) css = await res.text();
      } catch {
        // 拉取失败则退回绝对链接
      }
      if (!css) {
        linkEl.setAttribute("href", orig.href);
        return;
      }
      const style = document.createElement("style");
      style.setAttribute(
        "data-snapshot-source",
        orig.getAttribute("href") || orig.href || "",
      );
      style.textContent = css;
      linkEl.replaceWith(style);
    }),
  );

  // 静态快照：去掉脚本与动态浮层，保留导航、搜索栏、结果和页脚
  clone.querySelectorAll("script").forEach((el) => el.remove());
  ["#card-modal", "#block-chart-tooltip", "#app-toast"].forEach((sel) => {
    clone.querySelectorAll(sel).forEach((el) => el.remove());
  });

  const head = clone.querySelector("head");
  if (head) {
    const base = document.createElement("base");
    base.setAttribute("href", `${window.location.origin}/`);
    head.prepend(base);
  }

  const target = String(lastResult.target || "ip").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 40);
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  const html = `<!doctype html>\n${clone.outerHTML}`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ip-blockcheck-${target}-${stamp}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast(t("blockSnapshotSaved"));
}

/* -------------------------------------------------------------------------- */
/* 自动刷新                                                                     */
/* -------------------------------------------------------------------------- */

function clearAutoTimer() {
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = null;
  }
}

function scheduleAutoRefresh(delayMs) {
  clearAutoTimer();
  if (!settings.auto) return;
  if (!lastResult || lastResult.mode === "mtr" || lastResult.mode === "bgp") return;
  const delay =
    typeof delayMs === "number"
      ? delayMs
      : Math.max(2, Number(settings.interval) || DEFAULT_SETTINGS.interval) * 1000;
  autoTimer = setTimeout(async () => {
    autoTimer = null;
    if (document.hidden) {
      scheduleAutoRefresh();
      return;
    }
    const view = document.getElementById("view-gfw");
    if (view && view.hidden) return;
    if (running) {
      scheduleAutoRefresh();
      return;
    }
    await runBlockcheckCurrent(true, { silent: true, auto: true });
  }, delay);
}

/* -------------------------------------------------------------------------- */
/* MTR（按需启动 + 轮询）                                                        */
/* -------------------------------------------------------------------------- */

function hideMtrPanel() {
  const panel = document.getElementById("block-mtr-panel");
  if (panel) panel.hidden = true;
  const body = document.getElementById("block-mtr-body");
  if (body) body.innerHTML = "";
}

function syncMtrImageButton() {
  const btn = document.getElementById("btn-block-mtr-image");
  if (!btn) return;
  btn.hidden = !mtrState || mtrState.mode === "all";
}

function showMtrPanel(title, statusText) {
  const panel = document.getElementById("block-mtr-panel");
  if (!panel) return;
  panel.hidden = false;
  const titleEl = document.getElementById("block-mtr-title");
  if (titleEl) titleEl.textContent = title;
  const statusEl = document.getElementById("block-mtr-status");
  if (statusEl) statusEl.textContent = statusText || "";
  syncMtrImageButton();
}

function stopMtrTaskOnly(st) {
  if (!st || st.stoppedTask || !st.session?.streamId) return;
  st.stoppedTask = true;
  const url = `/api/blockcheck?action=mtrStop&stream=${encodeURIComponent(st.session.streamId)}&origin=${encodeURIComponent(st.session.origin)}`;
  fetch(url, { cache: "no-store", keepalive: true }).catch(() => {});
}

function stopMtrSession({ hide = true, clearInline = true } = {}) {
  const st = mtrState;
  if (!st) {
    if (hide) hideMtrPanel();
    return;
  }
  if (st.timer) clearTimeout(st.timer);
  mtrState = null;
  stopMtrTaskOnly(st);
  if (st.inline && clearInline) {
    mtrInlineOpen.clear();
    mtrInlineSeq += 1;
    applyMtrInlineToDom();
  }
  if (hide && !st.inline) hideMtrPanel();
}

function parseMtrReportRows(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const rows = [];
  let seenHeader = false;
  let pos = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/Loss%/.test(line) && /\bSnt\b/.test(line)) {
      const find = (re) => {
        const m = line.match(re);
        return m && typeof m.index === "number" ? m.index : -1;
      };
      const loss = find(/Loss%/);
      const snt = find(/\bSnt\b/);
      const last = find(/\bLast\b/);
      const avg = find(/\bAvg\b/);
      const best = find(/\bBest\b/);
      const wrst = find(/\bWrst\b/);
      const stdev = find(/\bStDev\b/);
      const asn = find(/\bAS\b/);
      if ([loss, snt, last, avg, best, wrst, stdev, asn].every((v) => v >= 0)) {
        pos = { loss, snt, last, avg, best, wrst, stdev, asn };
        seenHeader = true;
      }
      continue;
    }
    if (!seenHeader || !pos || !/^\s*\d+/.test(line)) continue;
    const cut = (a, b) => line.slice(a, b).trim();
    const nameStart = pos.asn + 6;
    const ptrStart = pos.asn + 26;
    const hop = (line.match(/^\s*(\d+)/) || [])[1] || "";
    const hostPart = line.slice(0, pos.loss).replace(/^\s*\d+\.?\s*/, "").trim();
    rows.push({
      hop,
      host: hostPart,
      loss: cut(pos.loss, pos.snt),
      snt: cut(pos.snt, pos.last),
      last: cut(pos.last, pos.avg),
      avg: cut(pos.avg, pos.best),
      best: cut(pos.best, pos.wrst),
      wrst: cut(pos.wrst, pos.stdev),
      stdev: cut(pos.stdev, pos.asn),
      asn: cut(pos.asn, nameStart),
      name: cut(nameStart, ptrStart),
      ptr: ptrStart < line.length ? line.slice(ptrStart).trim() : "",
    });
  }
  return rows;
}

function renderMtrReportHtml(text) {
  const rows = parseMtrReportRows(text);
  if (!rows.length) {
    return `<pre class="block-mtr-output">${escapeHtml(text)}</pre>`;
  }
  const headers = ["#", "Host", "Loss%", "Snt", "Last", "Avg", "Best", "Wrst", "StDev", "AS", "Name", "PTR"];
  const head = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;
  const num = (v) => {
    const n = Number.parseFloat(String(v == null ? "" : v));
    return Number.isFinite(n) ? n : null;
  };
  const body = rows
    .map(
      (r) => `<tr>
        <td class="num">${escapeHtml(r.hop)}</td>
        <td class="mtr-host">${escapeHtml(r.host || "-")}</td>
        <td class="num"${lossBgStyle(num(r.loss))}>${escapeHtml(r.loss || "-")}</td>
        <td class="num">${escapeHtml(r.snt || "-")}</td>
        <td class="num"${latencyBgStyle(num(r.last))}>${escapeHtml(r.last || "-")}</td>
        <td class="num"${latencyBgStyle(num(r.avg))}>${escapeHtml(r.avg || "-")}</td>
        <td class="num"${latencyBgStyle(num(r.best))}>${escapeHtml(r.best || "-")}</td>
        <td class="num"${latencyBgStyle(num(r.wrst))}>${escapeHtml(r.wrst || "-")}</td>
        <td class="num"${stdevBgStyle(num(r.stdev))}>${escapeHtml(r.stdev || "-")}</td>
        <td class="num">${escapeHtml(r.asn || "-")}</td>
        <td>${escapeHtml(r.name || "-")}</td>
        <td>${escapeHtml(r.ptr || "")}</td>
      </tr>`,
    )
    .join("");
  return `<div class="block-mtr-table-wrap"><table class="block-mtr-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

function nodeLabelFromMeta(id, metaMap) {
  const meta = metaMap && metaMap[id];
  if (!meta) return id;
  const en = isEn();
  const parts = [locationLabel(meta.location, en), providerLabel(meta.provider, en)].filter(
    (x) => x && x !== "-",
  );
  return parts.length ? parts.join(" · ") : id;
}

function updateMtrStatus(st, elapsed, finished) {
  const el = document.getElementById("block-mtr-status");
  if (!el) return;
  const returned = st.mode === "node" ? (st.rows.has(st.node) ? 1 : 0) : st.rows.size;
  if (finished) {
    el.textContent = `${t("blockMtrDone")} · ${t("blockMtrReceived")} ${returned}`;
    return;
  }
  const pending = typeof st.pending === "number" ? ` · ${t("blockMtrPending")} ${st.pending}` : "";
  el.textContent = `${t("blockMtrReceived")} ${returned}${pending} · ${elapsed}s`;
}

function renderMtrNodeView(st) {
  const body = document.getElementById("block-mtr-body");
  if (!body) return;
  const row = st.rows.get(st.node);
  if (row?.text) {
    body.innerHTML = renderMtrReportHtml(row.text);
  } else {
    body.innerHTML = `<div class="card-subtitle block-mtr-wait">${escapeHtml(t("blockMtrWaiting"))}</div>`;
  }
}

function appendMtrRows(st) {
  const list = document.getElementById("block-mtr-list");
  if (!list) return;
  for (const [id, row] of st.rows.entries()) {
    if (st.rendered.has(id) || !row?.text) continue;
    st.rendered.add(id);
    const det = document.createElement("details");
    det.className = "block-mtr-item";
    const label = nodeLabelFromMeta(id, st.meta);
    const safeId = escapeHtml(id);
    det.innerHTML = `<summary><span class="block-mtr-node">${escapeHtml(label)}</span> <span class="card-subtitle mono">${safeId}</span></summary>
      <div class="block-mtr-item-actions">
        <button type="button" class="action-chip-btn" data-mtr-copy-node="${safeId}">${escapeHtml(t("blockMtrCopy"))}</button>
        <button type="button" class="action-chip-btn" data-mtr-image-node="${safeId}">${escapeHtml(t("blockSaveImageBtn"))}</button>
      </div>
      ${renderMtrReportHtml(row.text)}`;
    list.appendChild(det);
  }
}

async function pollMtr() {
  const st = mtrState;
  if (!st || !st.session) return;
  st.timer = null;
  const params = new URLSearchParams({
    action: "mtrPoll",
    stream: st.session.streamId,
    origin: st.session.origin,
  });
  if (st.mode === "node" && st.node) params.set("node", st.node);
  let data = null;
  try {
    const res = await fetchWithTimeout(`/api/blockcheck?${params.toString()}`, { cache: "no-store" }, 12000);
    data = await res.json();
  } catch {
    data = null;
  }
  if (!mtrState || mtrState !== st) return;
  const elapsed = Math.floor((Date.now() - st.startedAt) / 1000);
  st.elapsed = elapsed;
  if (data && data.ok) {
    if (typeof data.pending === "number") st.pending = data.pending;
    for (const row of data.rows || []) {
      if (row && row.id && row.text) {
        st.rows.set(row.id, row);
        if (row.ts && Number(row.ts) > (st.lastResultAt || 0)) {
          st.lastResultAt = Number(row.ts);
        }
      }
    }
    const done = st.pending === 0 && elapsed >= 5;
    if (done || elapsed * 1000 >= MTR_MAX_MS) {
      stopMtrTaskOnly(st);
      st.finished = true;
      if (st.inline) renderInlineMtrState(st);
      else {
        if (st.mode === "all") appendMtrRows(st);
        else renderMtrNodeView(st);
        updateMtrStatus(st, elapsed, true);
      }
      return;
    }
    if (st.inline) {
      renderInlineMtrState(st);
    } else {
      if (st.mode === "all") appendMtrRows(st);
      else renderMtrNodeView(st);
      updateMtrStatus(st, elapsed, false);
    }
    st.timer = setTimeout(pollMtr, MTR_POLL_MS);
    return;
  }
  if (elapsed * 1000 >= MTR_MAX_MS) {
    stopMtrTaskOnly(st);
    st.finished = true;
    if (st.inline) renderInlineMtrState(st);
    else updateMtrStatus(st, elapsed, true);
    return;
  }
  if (st.inline) renderInlineMtrState(st);
  else updateMtrStatus(st, elapsed, false);
  st.timer = setTimeout(pollMtr, MTR_POLL_MS);
}

function mtrKey(target, command) {
  const six = /6$/.test(command) || false;
  return `${target}|${six ? "mtr6" : "mtr"}`;
}

async function ensureMtrSession(target, six, inline = false) {
  const key = mtrKey(target, six ? "mtr6" : "mtr");
  if (mtrState && mtrState.targetKey === key && mtrState.session) {
    if (inline) {
      mtrState.inline = true;
      hideMtrPanel();
    }
    return mtrState;
  }
  if (mtrState) stopMtrSession({ hide: false, clearInline: false });
  const cmd = six ? "mtr6" : "mtr";
  const res = await fetchWithTimeout(
    `/api/blockcheck?target=${encodeURIComponent(target)}&cmd=${cmd}&fresh=1`,
    { cache: "no-store" },
    20000,
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok || data.mode !== "mtr" || !data.mtr) {
    throw new Error((data && data.error) || `HTTP ${res.status}`);
  }
  mtrState = {
    targetKey: key,
    session: data.mtr,
    meta: data.mtr.nodesMeta || {},
    rows: new Map(),
    rendered: new Set(),
    pending: null,
    lastResultAt: 0,
    timer: null,
    mode: inline ? "node" : "all",
    node: "",
    inline: Boolean(inline),
    background: false,
    startedAt: Date.now(),
    stoppedTask: false,
    finished: false,
    command: data.command,
    target: data.resolved || data.target || target,
  };
  return mtrState;
}

function adoptMtrStream(data) {
  const ms = data && data.mtrStream;
  if (!ms || !ms.streamId) return;
  const key = currentMtrInlineKey(data);
  const keepRows =
    mtrState && mtrState.inline && mtrState.targetKey === key
      ? new Map(mtrState.rows)
      : null;
  if (mtrState) {
    stopMtrSession({
      hide: !mtrState.inline,
      clearInline: false,
    });
  }
  const meta = {};
  for (const node of [...(data.global?.nodes || []), ...(data.cn?.nodes || [])]) {
    if (node && node.id) {
      meta[node.id] = { location: node.location || "", provider: node.provider || "" };
    }
  }
  const prevMtrAt = keepRows && mtrState ? mtrState.lastResultAt || 0 : 0;
  mtrState = {
    targetKey: key,
    session: { streamId: String(ms.streamId), origin: ms.origin, nodesMeta: meta },
    meta,
    rows: keepRows || new Map(),
    rendered: new Set(),
    pending: null,
    lastResultAt: prevMtrAt,
    timer: null,
    mode: "all",
    node: "",
    inline: true,
    background: true,
    startedAt: Date.now(),
    stoppedTask: false,
    finished: false,
    command: data.command,
    target: data.resolved || data.target || "",
  };
  mtrInlineKey = key;
  syncMtrImageButton();
  mtrState.timer = setTimeout(pollMtr, 1500);
}

function currentMtrInlineKey(data) {
  const target = String((data && (data.resolved || data.target)) || "");
  const six = /6$/.test((data && data.command) || "") || (data && data.version) === "IPv6";
  return `${target}|${six ? "mtr6" : "mtr"}`;
}

function fillInlineMtrRow(nodeId) {
  const row = document.querySelector(`#block-result [data-mtr-inline="${nodeId}"]`);
  if (!row) return;
  const st =
    mtrState && mtrState.inline && mtrState.targetKey === mtrInlineKey ? mtrState : null;
  const report = st?.rows.get(nodeId);
  const out = row.querySelector(`[data-mtr-out="${nodeId}"]`);
  const status = row.querySelector(`[data-mtr-status="${nodeId}"]`);
  if (out) {
    if (report?.text) {
      out.hidden = false;
      if (out._mtrText !== report.text) {
        out.innerHTML = renderMtrReportHtml(report.text);
        out._mtrText = report.text;
      }
    } else {
      out.hidden = true;
      out.innerHTML = "";
      out._mtrText = "";
    }
  }
  if (status) {
    if (report?.text) status.textContent = t("blockMtrReceived");
    else if (st) {
      status.textContent = st.finished
        ? t("blockMtrDone")
        : t("blockMtrWaiting");
    } else status.textContent = t("blockMtrWaiting");
  }
}

function renderInlineMtrState(st) {
  for (const id of mtrInlineOpen) fillInlineMtrRow(id);
  if (st && st.finished) {
    // 已停任务，保持已打开行状态
  }
}

function applyMtrInlineToDom() {
  const data = lastResult;
  if (!data) return;
  const key = currentMtrInlineKey(data);
  if (mtrInlineKey !== key) {
    mtrInlineKey = key;
    mtrInlineOpen.clear();
    mtrInlineSeq += 1;
    if (mtrState?.inline) stopMtrSession({ hide: false, clearInline: false });
  }
  const rows = [...document.querySelectorAll("#block-result [data-mtr-inline]")];
  if (!rows.length) return;
  const allOpen = rows.every((row) =>
    mtrInlineOpen.has(row.getAttribute("data-mtr-inline") || ""),
  );
  const headerBtn = document.getElementById("btn-block-mtr-toggle-all");
  if (headerBtn) headerBtn.setAttribute("aria-expanded", String(allOpen));
  const arrow = headerBtn?.querySelector(".block-mtr-arrow");
  if (arrow) arrow.textContent = allOpen ? "▴" : "▾";
  for (const row of rows) {
    const id = row.getAttribute("data-mtr-inline") || "";
    const open = mtrInlineOpen.has(id);
    row.hidden = !open;
    const toggle = row.previousElementSibling?.querySelector("[data-block-mtr-node]");
    if (toggle) {
      toggle.textContent = open ? t("blockMtrHide") : t("blockMtrShow");
      toggle.setAttribute("aria-expanded", String(open));
    }
    if (open) fillInlineMtrRow(id);
  }
}

async function syncMtrInlinePolling() {
  const seq = ++mtrInlineSeq;
  if (!mtrInlineOpen.size) {
    if (mtrState?.inline && !mtrState.background) {
      stopMtrSession({ hide: false, clearInline: false });
    }
    return;
  }
  const data = lastResult;
  if (!data) return;
  const target = data.resolved || data.target;
  if (!target) return;
  const six = /6$/.test(data.command || "") || data.version === "IPv6";
  let st;
  try {
    st = await ensureMtrSession(target, six, true);
  } catch (e) {
    if (seq !== mtrInlineSeq) return;
    showToast(`${t("blockMtrFailed")}${String((e && e.message) || e || "")}`);
    mtrInlineOpen.clear();
    applyMtrInlineToDom();
    return;
  }
  if (seq !== mtrInlineSeq || !mtrInlineOpen.size) return;
  st.inline = true;
  applyMtrInlineToDom();
  if (st.stoppedTask || st.finished) return;
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  st.mode = st.background || mtrInlineOpen.size > 1 ? "all" : "node";
  st.node = st.mode === "node" ? [...mtrInlineOpen][0] : "";
  if (!st.startedAt) st.startedAt = Date.now();
  st.timer = setTimeout(pollMtr, 0);
}

function toggleMtrNode(nodeId) {
  if (!nodeId) return;
  if (mtrInlineOpen.has(nodeId)) mtrInlineOpen.delete(nodeId);
  else mtrInlineOpen.add(nodeId);
  applyMtrInlineToDom();
  void syncMtrInlinePolling();
}

function toggleAllMtrRows() {
  const rows = [...document.querySelectorAll("#block-result [data-mtr-inline]")];
  if (!rows.length) return;
  const ids = rows
    .map((row) => row.getAttribute("data-mtr-inline") || "")
    .filter(Boolean);
  const allOpen = ids.length > 0 && ids.every((id) => mtrInlineOpen.has(id));
  if (allOpen) mtrInlineOpen.clear();
  else ids.forEach((id) => mtrInlineOpen.add(id));
  applyMtrInlineToDom();
  void syncMtrInlinePolling();
}

function startMtrForCommand(data) {
  if (mtrState) stopMtrSession({ hide: false, clearInline: false });
  mtrInlineOpen.clear();
  mtrInlineSeq += 1;
  mtrInlineKey = "";
  const target = data.resolved || data.target || "";
  mtrState = {
    targetKey: `${target}|${/6$/.test(data.command || "") ? "mtr6" : "mtr"}`,
    session: data.mtr,
    meta: data.mtr?.nodesMeta || {},
    rows: new Map(),
    rendered: new Set(),
    pending: null,
    lastResultAt: 0,
    timer: null,
    mode: "all",
    node: "",
    inline: false,
    startedAt: Date.now(),
    stoppedTask: false,
    finished: false,
    command: data.command,
    target,
  };
  showMtrPanel(`${t("blockMtrAllTitle")} · ${data.target || target}`, t("blockMtrStarting"));
  syncMtrImageButton();
  const body = document.getElementById("block-mtr-body");
  if (body) body.innerHTML = `<div id="block-mtr-list"></div>`;
  mtrState.timer = setTimeout(pollMtr, 0);
}

function copyMtrText() {
  if (!mtrState) return;
  let text = "";
  if (mtrState.mode === "node") {
    text = mtrState.rows.get(mtrState.node)?.text || "";
  } else {
    text = [...mtrState.rows.entries()]
      .map(
        ([id, row]) =>
          `===== ${nodeLabelFromMeta(id, mtrState.meta)} (${id}) =====\n${row.text}`,
      )
      .join("\n\n");
  }
  if (!text) {
    showToast(t("blockMtrWaiting"));
    return;
  }
  copyText(text, t("blockMtrCopied"));
}

function copyMtrNodeText(nodeId) {
  const row = mtrState?.rows.get(nodeId);
  if (!row?.text) {
    showToast(t("blockMtrWaiting"));
    return;
  }
  copyText(row.text, t("blockMtrCopied"));
}

function saveMtrNodeImage(nodeId) {
  const st = mtrState;
  if (!st) return;
  const row = st.rows.get(nodeId);
  if (!row?.text) {
    showToast(t("blockMtrWaiting"));
    return;
  }
  const target = lastResult?.target || st.target || "";
  window.dispatchEvent(
    new CustomEvent("blockcheck:mtr-image", {
      detail: {
        text: row.text,
        target,
        nodeId,
        nodeLabel: nodeLabelFromMeta(nodeId, st.meta),
        checkedAt: row.ts ? new Date(row.ts).toISOString() : new Date().toISOString(),
      },
    }),
  );
}

/* -------------------------------------------------------------------------- */
/* 主检查                                                                       */
/* -------------------------------------------------------------------------- */

function splitCommand(raw) {
  const text = String(raw || "").trim();
  const m = text.match(/^([A-Za-z0-9]+)\s+([\s\S]+)$/);
  if (m) {
    const cmd = m[1].toLowerCase() === "port" ? "tcp" : m[1].toLowerCase();
    const known = ["ping", "ping6", "mtr", "mtr6", "chart", "chart6", "tcp", "tcp6", "dig", "bgp"];
    if (known.includes(cmd)) return { cmd, subject: m[2].trim() };
  }
  if (/^(?:\[[^\]]+\]|[^:\s]+):\d{1,5}$/.test(text)) return { cmd: "tcp", subject: text };
  return { cmd: "ping", subject: text };
}

function roundLive1(v) {
  return Math.round(v * 10) / 10;
}

function roundLive2(v) {
  return Math.round(v * 100) / 100;
}

function roundLive3(v) {
  return Math.round(v * 1000) / 1000;
}

function medianLive(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function emptyLiveStat() {
  return {
    success: 0,
    timeout: 0,
    rttSum: 0,
    rttCount: 0,
    sumSq: 0,
    best: null,
    worst: null,
    lastRtt: null,
    samples: [],
    text: "",
  };
}

function pushLiveSample(st, sample) {
  st.samples.push(sample);
  if (st.samples.length > MAX_LIVE_SAMPLES) st.samples.shift();
}

function addLiveRtt(st, ms) {
  st.rttSum += ms;
  st.rttCount += 1;
  st.sumSq += ms * ms;
  if (st.best === null || ms < st.best) st.best = ms;
  if (st.worst === null || ms > st.worst) st.worst = ms;
}

function applyLiveRows(live, rows) {
  for (const row of rows) {
    const id = row && row.node_id;
    const result = row && row.result;
    if (!id || typeof result !== "number" || result === -1000) continue;
    const text = row.text || "";
    const ts = Number(row.timestamp_ms) || Date.now();
    const sig = `${id}:${ts}:${result}:${text.length}`;
    if (live.seen.has(sig)) continue;
    live.seen.add(sig);
    if (ts > (live.lastPingResultAt || 0)) live.lastPingResultAt = ts;
    let st = live.stats.get(id);
    if (!st) {
      st = emptyLiveStat();
      live.stats.set(id, st);
    }
    if (live.mode === "tcp") {
      // ping.pe tcp: 0 = 成功无延迟，1/负数 = 失败，>1 = 成功且耗时（微秒）
      if (result === 1 || result < 0) {
        st.timeout += 1;
        st.lastRtt = null;
        pushLiveSample(st, { t: ts, v: null });
      } else {
        st.success += 1;
        if (result > 1) {
          const ms = result / 1000;
          addLiveRtt(st, ms);
          st.lastRtt = ms;
          pushLiveSample(st, { t: ts, v: roundLive2(ms) });
        } else {
          st.lastRtt = null;
        }
      }
    } else if (live.mode === "dns") {
      if (result >= 0) {
        st.success += 1;
        if (text) st.text = text;
      } else if (result === -2000 || result < 0) {
        st.timeout += 1;
      }
    } else {
      if (result >= 0) {
        const ms = result / 1000;
        st.success += 1;
        addLiveRtt(st, ms);
        st.lastRtt = ms;
        pushLiveSample(st, { t: ts, v: roundLive2(ms) });
      } else if (result === -2000) {
        st.timeout += 1;
        st.lastRtt = null;
        pushLiveSample(st, { t: ts, v: null });
      }
    }
  }
}

function summarizeLiveNode(live, node) {
  const st = live.stats.get(node.id) || emptyLiveStat();
  const success = st.success || 0;
  const timeout = st.timeout || 0;
  const completed = success + timeout;
  const rttCount = st.rttCount || 0;
  let status = "unknown";
  if (success > 0) status = "ok";
  else if (timeout > 0) status = "timeout";
  const avg = rttCount > 0 ? st.rttSum / rttCount : null;
  let stdev = null;
  if (avg !== null) {
    const variance = st.sumSq / rttCount - avg * avg;
    stdev = Math.sqrt(Math.max(0, variance));
  }
  return {
    id: node.id,
    location: node.location || "",
    provider: node.provider || "",
    status,
    success,
    timeout,
    completed,
    sent: completed,
    lossPct: completed > 0 ? roundLive1((timeout / completed) * 100) : null,
    lastRttMs: typeof st.lastRtt === "number" ? roundLive3(st.lastRtt) : null,
    avgRttMs: avg !== null ? roundLive2(avg) : null,
    bestRttMs: typeof st.best === "number" ? roundLive3(st.best) : null,
    worstRttMs: typeof st.worst === "number" ? roundLive3(st.worst) : null,
    stdevMs: stdev !== null ? roundLive2(stdev) : null,
    rttMs: avg !== null ? roundLive2(avg) : null,
    samples: st.samples.slice(-MAX_LIVE_SAMPLES),
    text: st.text || "",
  };
}

function buildLiveResult(live, initial = false) {
  const nodes = live.nodes.map((node) => summarizeLiveNode(live, node));
  const cnNodes = nodes.filter((n) => String(n.id).startsWith("CN_"));
  const globalNodes = nodes.filter((n) => !String(n.id).startsWith("CN_"));
  const cnMeasuredNodes = cnNodes.filter((n) => n.status !== "unknown");
  const cnMeasured = cnMeasuredNodes.length;
  const cnReachable = cnMeasuredNodes.filter((n) => n.status === "ok").length;
  const cnTimeout = cnMeasuredNodes.filter((n) => n.status === "timeout").length;
  const cnUnknown = Math.max(0, cnNodes.length - cnMeasured);
  const globalMeasuredNodes = globalNodes.filter((n) => n.status !== "unknown");
  const globalMeasured = globalMeasuredNodes.length;
  const globalReachable = globalNodes.filter((n) => n.success > 0).length;
  const globalTimeout = globalNodes.filter((n) => n.status === "timeout").length;
  const globalRtts = globalNodes
    .filter((n) => n.success > 0 && typeof n.avgRttMs === "number")
    .map((n) => n.avgRttMs);
  const globalMedian = medianLive(globalRtts);

  let verdict = "unknown";
  if (live.mode === "dns") {
    verdict = "dns";
  } else {
    const cnTotal = cnNodes.length;
    const globalReachRatio = globalMeasured > 0 ? globalReachable / globalMeasured : 0;
    const globallyReachableEnough = globalReachable >= 5 && globalReachRatio >= 0.2;
    if (cnReachable > 0) {
      verdict = cnTimeout > 0 || cnUnknown > 0 ? "partial" : "clean";
    } else if (cnTotal > 0 && cnTimeout === cnTotal) {
      verdict = globallyReachableEnough ? "blocked" : "unreachable";
    } else if (cnMeasured === 0 && globalMeasured > 0 && globalReachable === 0) {
      verdict = "unreachable";
    }
  }

  const mtrAt = (mtrState && mtrState.lastResultAt) || 0;
  let readiness = "waiting_for_results";
  if (live.lastPingResultAt || mtrAt) {
    readiness = "partial";
    let mtrOk = !live.hasMtr;
    if (live.hasMtr) {
      const mtrKey = currentMtrInlineKey({
        resolved: live.resolved,
        target: live.target,
        command: live.command,
        version: live.version,
      });
      const sameMtr = mtrState && mtrState.targetKey === mtrKey;
      if (sameMtr) {
        const total = mtrState.meta ? Object.keys(mtrState.meta).length : 0;
        const pending = Number(mtrState.pending);
        const ratio = total > 0 && Number.isFinite(pending) ? pending / total : 1;
        // 与原站一致：MTR 未完成节点比例 ≤ 10% 也算就绪
        mtrOk = pending === 0 || (total > 0 && ratio <= 0.1);
      }
    }
    if (live.lastPingResultAt && live.pingPending === 0 && mtrOk) {
      readiness = "complete";
    }
  }

  return {
    ok: true,
    live: true,
    liveInitial: Boolean(initial),
    mode: live.mode,
    command: live.command,
    query: live.query,
    target: live.target,
    subject: live.subject,
    port: live.port,
    resolved: live.resolved,
    version: live.version,
    verdict,
    context: live.context,
    dns: live.dns,
    mtrStream: initial ? live.mtrStream : null,
    cn: {
      total: cnNodes.length,
      measured: cnMeasured,
      reachable: cnReachable,
      timeout: cnTimeout,
      unknown: cnUnknown,
      nodes: cnNodes,
    },
    global: {
      total: globalNodes.length,
      measured: globalMeasured,
      reachable: globalReachable,
      timeout: globalTimeout,
      unknown: Math.max(0, globalNodes.length - globalMeasured),
      medianRttMs: typeof globalMedian === "number" ? roundLive1(globalMedian) : null,
      nodes: globalNodes,
    },
    pingerCount: live.pingerCount,
    startedAt: live.startedAt,
    lastPingResultAt: live.lastPingResultAt || 0,
    lastMtrResultAt: mtrAt,
    readiness,
    elapsedMs: Date.now() - live.startedAt,
    checkedAt: live.checkedAt || new Date().toISOString(),
    source: "ping.pe",
    polls: live.polls,
    intervalS: live.intervalS,
    denseMode: live.denseMode,
  };
}

function stopLiveSession() {
  const live = liveState;
  if (!live) return;
  if (live.timer) clearTimeout(live.timer);
  live.stopped = true;
  liveState = null;
  if (live.streamId) {
    const url = `/api/blockcheck?action=taskStop&stream=${encodeURIComponent(live.streamId)}&origin=${encodeURIComponent(live.origin)}`;
    fetch(url, { cache: "no-store", keepalive: true }).catch(() => {});
  }
}

async function pollLive() {
  const live = liveState;
  if (!live || live.stopped) return;
  live.timer = null;
  if (live.polling) {
    live.timer = setTimeout(pollLive, Math.max(800, live.intervalS * 1000));
    return;
  }
  live.polling = true;
  try {
    const res = await fetchWithTimeout(
      `/api/blockcheck?action=pingPoll&stream=${encodeURIComponent(live.streamId)}&origin=${encodeURIComponent(live.origin)}`,
      { cache: "no-store" },
      15000,
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    if (!liveState || liveState !== live || live.stopped) return;
    live.polls += 1;
    live.pingPending = Number(data.pending) || 0;
    live.checkedAt = new Date().toISOString();
    applyLiveRows(live, data.rows || []);
    const result = buildLiveResult(live, false);
    lastResult = result;
    renderBlockResult(result);
  } catch {
    if (!liveState || liveState !== live) return;
  } finally {
    live.polling = false;
  }
  if (liveState === live && !live.stopped) {
    if (live.polls >= live.maxPolls) {
      stopLiveSession();
      return;
    }
    live.timer = setTimeout(pollLive, Math.max(800, live.intervalS * 1000));
  }
}

function startLiveSession(start, raw) {
  stopLiveSession();
  clearAutoTimer();
  // 每次新检测默认收起所有 MTR 报告（同目标重测也不沿用上次展开状态）
  mtrInlineOpen.clear();
  mtrInlineKey = "";
  mtrInlineSeq += 1;
  if (mtrState?.inline) stopMtrSession({ hide: false, clearInline: false });
  const nodes = Array.isArray(start.nodes) ? start.nodes.filter((n) => n && n.id) : [];
  const meta = new Map();
  const stats = new Map();
  for (const node of nodes) {
    meta.set(node.id, node);
    stats.set(node.id, emptyLiveStat());
  }
  liveState = {
    mode: start.mode,
    command: start.command,
    query: raw,
    target: start.target,
    subject: start.subject,
    port: start.port,
    resolved: start.resolved,
    version: start.version,
    context: start.context,
    dns: start.dns,
    streamId: String(start.streamId || ""),
    origin: start.origin,
    mtrStream: start.mtrStream || null,
    intervalS: Number(start.intervalS) || settings.interval,
    denseMode: Number(start.denseMode) || 0,
    nodes,
    meta,
    stats,
    order: nodes.map((n) => n.id),
    startedAt: Number(start.startedAt) || Date.now(),
    startedAtWall: Number(start.startedAt) || Date.now(),
    lastPingResultAt: 0,
    pingPending: null,
    hasMtr: Boolean(start.mtrStream),
    checkedAt: start.checkedAt || new Date().toISOString(),
    polls: 0,
    maxPolls: /^chart/i.test(start.command || "") ? 700 : 200,
    seen: new Set(),
    polling: false,
    timer: null,
    stopped: false,
    pingerCount: Number(start.pingerCount) || 0,
  };
  lastRunRaw = raw;
  syncUrl(raw);
  renderBlockResult(buildLiveResult(liveState, true));
  syncSettingsInputs();
  liveState.timer = setTimeout(pollLive, 400);
}

export async function runBlockcheckCurrent(fresh = false, opts = {}) {
  const silent = Boolean(opts.silent);
  const auto = Boolean(opts.auto);
  if (running) return;
  const input = document.getElementById("block-input");
  const box = document.getElementById("block-result");
  const button = document.getElementById("btn-block-submit");
  const raw = input ? input.value.trim() : "";
  if (!raw) {
    if (!silent) {
      showToast(t("blockInvalid"));
      input?.focus();
    }
    return;
  }
  if (applySetCommand(raw)) {
    clearAutoTimer();
    return;
  }
  const parsed = splitCommand(raw);
  if (parsed.cmd === "bgp") {
    const subject = parsed.subject.replace(/^https?:\/\//i, "").trim();
    if (!subject) {
      showToast(t("blockInvalid"));
      return;
    }
    clearAutoTimer();
    window.open(`https://bgp.ping.pe/${subject}`, "_blank", "noopener");
    showToast(t("blockBgpOpening"));
    lastRunRaw = raw;
    syncUrl(raw);
    return;
  }
  if (!silent) clearAutoTimer();
  stopLiveSession();
  running = true;
  if (button) button.disabled = true;
  if (!box) {
    running = false;
    if (button) button.disabled = false;
    return;
  }
  if (!silent) {
    box.hidden = false;
    box.className = "lookup-result";
    box.innerHTML = `<div class="is-loading-pulse">${escapeHtml(t("blockLoading"))}</div>`;
  }

  try {
    const params = new URLSearchParams({
      action: "start",
      target: raw,
      interval: String(settings.interval),
      dense: settings.dense ? "1" : "0",
    });
    const res = await fetchWithTimeout(
      `/api/blockcheck?${params.toString()}`,
      { cache: "no-store" },
      30000,
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    lastRunRaw = raw;
    if (data.mode === "mtr") {
      lastResult = data;
      syncUrl(raw);
      renderMtrCommandResult(data);
      startMtrForCommand(data);
      syncSettingsInputs();
    } else {
      startLiveSession(data, raw);
    }
  } catch (e) {
    const isTimeout =
      e && (e.name === "AbortError" || /aborted|timeout/i.test(String(e.message || "")));
    const message = isTimeout
      ? t("blockTimeout")
      : `${t("blockError")}${String((e && e.message) || e || "")}`;
    if (silent) {
      showToast(message);
    } else {
      box.className = "lookup-result is-error";
      box.textContent = message;
    }
  } finally {
    running = false;
    if (button) button.disabled = false;
  }
}

/* -------------------------------------------------------------------------- */
/* 路由 / 初始化                                                                 */
/* -------------------------------------------------------------------------- */

export function prefillBlockcheckTarget(ip) {
  const input = document.getElementById("block-input");
  if (input && !input.value.trim() && ip) input.value = ip;
}

export function rerenderBlockcheck() {
  if (!lastResult) return;
  if (lastResult.mode === "mtr") renderMtrCommandResult(lastResult);
  else renderBlockResult(lastResult);
}

export function getLastBlockcheck() {
  return lastResult;
}

export function applyBlockcheckRouteParams(query) {
  const q = query || {};
  if (q.interval !== undefined && q.interval !== "") {
    settings.interval = clampInterval(q.interval);
  }
  if (q.dense === "0" || q.dense === "1") settings.dense = q.dense === "1";
  saveSettings();
  syncSettingsInputs();
  const target = typeof q.target === "string" ? q.target.trim() : "";
  const input = document.getElementById("block-input");
  if (target && input) {
    input.value = target;
    runBlockcheckCurrent(false);
  }
}

export function stopBlockcheckBackground() {
  clearAutoTimer();
  stopLiveSession();
  stopMtrSession({ hide: true });
}

function bindResultEvents(box) {
  if (!box || box.dataset.blockBound === "1") return;
  box.dataset.blockBound = "1";
  const copyTargetText = (el) => {
    if (!el) return;
    const value = el.getAttribute("data-copy-value") || el.textContent.trim();
    if (value) copyText(value, t("blockIpCopied"));
  };
  box.addEventListener("click", (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const copyTarget = target.closest(".block-ip-copy");
    if (copyTarget) {
      e.preventDefault();
      copyTargetText(copyTarget);
      return;
    }
    const chartSvg = target.closest(".block-chart-svg, .block-spark");
    if (chartSvg) {
      e.preventDefault();
      const info = findChartSample(chartSvg, e.clientX);
      if (info) copyChartSample(info);
      return;
    }
    if (target.closest("#btn-block-refresh")) {
      e.preventDefault();
      runBlockcheckCurrent(true);
      return;
    }
    if (target.closest("#btn-block-share")) {
      e.preventDefault();
      copyShareLink();
      return;
    }
    if (target.closest("#btn-block-snapshot")) {
      e.preventDefault();
      downloadBlockSnapshot();
      return;
    }
    const allMtrBtn = target.closest("#btn-block-mtr-toggle-all");
    if (allMtrBtn) {
      e.preventDefault();
      toggleAllMtrRows();
      return;
    }
    const mtrImageBtn = target.closest("[data-mtr-image-node]");
    if (mtrImageBtn) {
      e.preventDefault();
      saveMtrNodeImage(mtrImageBtn.getAttribute("data-mtr-image-node") || "");
      return;
    }
    const mtrCopyBtn = target.closest("[data-mtr-copy-node]");
    if (mtrCopyBtn) {
      e.preventDefault();
      copyMtrNodeText(mtrCopyBtn.getAttribute("data-mtr-copy-node") || "");
      return;
    }
    const mtrBtn = target.closest("[data-block-mtr-node]");
    if (mtrBtn) {
      e.preventDefault();
      toggleMtrNode(mtrBtn.getAttribute("data-block-mtr-node") || "");
    }
  });
  box.addEventListener("pointermove", (e) => {
    const target = e.target;
    if (!(target instanceof Element)) {
      chartHoverPos = null;
      hideChartTooltip();
      return;
    }
    const svg = target.closest(".block-chart-svg, .block-spark");
    if (!svg) {
      chartHoverPos = null;
      hideChartTooltip();
      return;
    }
    const info = findChartSample(svg, e.clientX);
    if (!info) {
      chartHoverPos = null;
      hideChartTooltip();
      return;
    }
    chartHoverPos = { x: e.clientX, y: e.clientY };
    showChartTooltip(info, e.clientX, e.clientY);
  });
  box.addEventListener("pointerleave", () => {
    // innerHTML 重建表格时也可能触发 pointerleave；短时间内忽略，保留悬停位置
    if (Date.now() - lastChartRenderAt < 120) return;
    chartHoverPos = null;
    hideChartTooltip();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const copyTarget = target.closest(".block-ip-copy");
    if (copyTarget) {
      e.preventDefault();
      copyTargetText(copyTarget);
      return;
    }
    if (target.closest("#btn-block-mtr-toggle-all")) {
      e.preventDefault();
      toggleAllMtrRows();
    }
  });
  box.addEventListener("change", (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.id === "block-auto-toggle") {
      settings.auto = target.checked;
      saveSettings();
      syncSettingsInputs();
      if (settings.auto) {
        scheduleAutoRefresh();
        showToast(t("blockAutoEnabled"));
      } else {
        clearAutoTimer();
        showToast(t("blockAutoDisabled"));
      }
    }
  });
}

export function initBlockcheckSection() {
  if (bound) return;
  bound = true;
  syncSettingsInputs();

  const form = document.getElementById("block-form");
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    runBlockcheckCurrent(false);
  });

  document.querySelectorAll("[data-block-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.blockPreset;
      const input = document.getElementById("block-input");
      if (!input || !val) return;
      input.value = val;
      runBlockcheckCurrent(false);
    });
  });

  const helpBtn = document.getElementById("btn-block-help");
  const helpPanel = document.getElementById("block-help-panel");
  const settingsBtn = document.getElementById("btn-block-settings");
  const settingsPanel = document.getElementById("block-settings-panel");
  const togglePanel = (btn, panel, otherBtn, otherPanel) => {
    if (!panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    btn?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && otherPanel) {
      otherPanel.hidden = true;
      otherBtn?.setAttribute("aria-expanded", "false");
    }
  };
  helpBtn?.addEventListener("click", () => togglePanel(helpBtn, helpPanel, settingsBtn, settingsPanel));
  settingsBtn?.addEventListener("click", () => {
    syncSettingsInputs();
    togglePanel(settingsBtn, settingsPanel, helpBtn, helpPanel);
  });

  const saveBtn = document.getElementById("btn-block-save-settings");
  saveBtn?.addEventListener("click", () => {
    const intervalEl = document.getElementById("block-interval");
    const denseEl = document.getElementById("block-dense-mode");
    const value = Number(intervalEl?.value);
    if (!Number.isFinite(value) || value < 2 || value > 60 || !Number.isInteger(value)) {
      showToast(t("blockSettingsInvalid"));
      intervalEl?.focus();
      return;
    }
    settings.interval = value;
    settings.dense = Boolean(denseEl?.checked);
    saveSettings();
    syncSettingsInputs();
    if (lastRunRaw) {
      syncUrl(lastRunRaw);
      const input = document.getElementById("block-input");
      if (input) input.value = lastRunRaw;
      showToast(t("blockSettingsSaved"));
      setTimeout(() => {
        void runBlockcheckCurrent(false);
      }, 0);
    } else {
      if (lastResult) rerenderBlockcheck();
      showToast(t("blockSettingsSaved"));
    }
  });

  const resultBox = document.getElementById("block-result");
  bindResultEvents(resultBox);

  document.getElementById("btn-block-mtr-copy")?.addEventListener("click", copyMtrText);
  document.getElementById("btn-block-mtr-image")?.addEventListener("click", () => {
    if (mtrState?.mode === "node") saveMtrNodeImage(mtrState.node);
  });
  document.getElementById("btn-block-mtr-close")?.addEventListener("click", () => {
    stopMtrSession({ hide: true });
  });
  document.getElementById("block-mtr-panel")?.addEventListener("click", (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const imageBtn = target.closest("[data-mtr-image-node]");
    if (imageBtn) {
      e.preventDefault();
      saveMtrNodeImage(imageBtn.getAttribute("data-mtr-image-node") || "");
      return;
    }
    const copyBtn = target.closest("[data-mtr-copy-node]");
    if (copyBtn) {
      e.preventDefault();
      copyMtrNodeText(copyBtn.getAttribute("data-mtr-copy-node") || "");
    }
  });

  window.addEventListener("pagehide", () => {
    stopLiveSession();
    stopMtrSession({ hide: false });
  });
}
