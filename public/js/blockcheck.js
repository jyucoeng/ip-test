/**
 * IP 墙了没：调用 /api/blockcheck（后端代理 ping.pe 中国节点 ICMP 探测），
 * 用本站的 lookup-result / lookup-grid / data-table / status-chip 样式渲染结果。
 */

import { getLang, t } from "./i18n.js?v=9d8c7ca411";
import { escapeHtml, fetchWithTimeout, showToast } from "./utils.js?v=9d8c7ca411";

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

let bound = false;
let running = false;
let lastResult = null;

function isEn() {
  return getLang() === "en";
}

function locationLabel(location, en) {
  const raw = String(location || "").replace(/^China,\s*/i, "").trim();
  if (!raw) return en ? "China" : "中国";
  return en ? raw : CITY_ZH[raw] || raw;
}

function providerLabel(provider, en) {
  const raw = String(provider || "").trim();
  if (!raw) return "-";
  return en ? raw : PROVIDER_ZH[raw] || raw;
}

function kvHtml(key, value) {
  return `<div class="lookup-kv"><span class="lookup-k">${escapeHtml(key)}</span><span class="lookup-v mono">${escapeHtml(value)}</span></div>`;
}

const VERDICT_MARKS = { blocked: "墙", partial: "!", clean: "✓", unreachable: "?", unknown: "?" };

function verdictMeta(verdict) {
  const map = {
    blocked: ["danger", "blockVerdictBlocked", "blockVerdictBlockedDesc"],
    partial: ["warn", "blockVerdictPartial", "blockVerdictPartialDesc"],
    clean: ["good", "blockVerdictClean", "blockVerdictCleanDesc"],
    unreachable: ["neutral", "blockVerdictUnreachable", "blockVerdictUnreachableDesc"],
    unknown: ["neutral", "blockVerdictUnknown", "blockVerdictUnknownDesc"],
  };
  const [cls, labelKey, descKey] = map[verdict] || map.unknown;
  return {
    cls,
    mark: VERDICT_MARKS[verdict] || "?",
    label: t(labelKey),
    desc: t(descKey),
  };
}

function renderBlockResult(data) {
  const box = document.getElementById("block-result");
  if (!box || !data) return;
  lastResult = data;
  const en = isEn();
  const cn = data.cn || {};
  const global = data.global || {};
  const cnNodes = Array.isArray(cn.nodes) ? cn.nodes : [];

  const verdict = verdictMeta(data.verdict);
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

  const rows = cnNodes
    .map((node) => {
      const statusCls =
        node.status === "ok" ? "good" : node.status === "timeout" ? "danger" : "neutral";
      const statusLabel =
        node.status === "ok"
          ? t("blockStatusReachable")
          : node.status === "timeout"
            ? t("blockStatusTimeout")
            : t("blockStatusUnknown");
      const rtt = typeof node.rttMs === "number" ? `${node.rttMs} ms` : "-";
      const loss = typeof node.lossPct === "number" ? `${node.lossPct}%` : "-";
      return `<tr>
        <td>
          <strong>${escapeHtml(locationLabel(node.location, en))}</strong>
          <span class="card-subtitle mono" style="font-size:11.5px;margin-left:5px">${escapeHtml(node.id || "")}</span>
        </td>
        <td>${escapeHtml(providerLabel(node.provider, en))}</td>
        <td><span class="status-chip ${statusCls}">${escapeHtml(statusLabel)}</span></td>
        <td class="mono">${escapeHtml(rtt)}</td>
        <td class="mono">${escapeHtml(loss)}</td>
      </tr>`;
    })
    .join("");

  const noRows = `<tr><td colspan="5" class="card-subtitle">${escapeHtml(t("blockStatusUnknown"))}</td></tr>`;
  const resolvedTag =
    data.resolved && data.resolved !== data.target
      ? `<span class="summary-tag tone-olive">${escapeHtml(t("blockResolved"))} ${escapeHtml(data.resolved)}</span>`
      : "";
  const versionTag = data.version
    ? `<span class="summary-tag tone-blue">${escapeHtml(data.version)}</span>`
    : "";

  box.hidden = false;
  box.className = "lookup-result";
  box.innerHTML = `
    <div class="lookup-result-head">
      <div>
        <div class="block-ip-line">
          <span class="lookup-ip-big">${escapeHtml(data.target || "-")}</span>
          <span class="block-verdict-badge is-${verdict.cls}" title="${escapeHtml(verdict.desc)}">
            <span class="block-verdict-mark">${escapeHtml(verdict.mark)}</span>
            <span>${escapeHtml(verdict.label)}</span>
          </span>
        </div>
        <div class="hero-badges" style="margin-top:8px">
          ${versionTag}
          ${resolvedTag}
        </div>
      </div>
      <div class="lookup-head-actions">
        <button type="button" id="btn-block-export-card" class="action-chip-btn">${escapeHtml(t("btnExportIpCard"))}</button>
        <div class="card-subtitle">${escapeHtml(t("blockCheckedAt"))} <span class="mono">${escapeHtml(checkedAt)}</span></div>
      </div>
    </div>
    <p class="card-subtitle" style="line-height:1.75;margin:0 0 12px">${escapeHtml(verdict.desc)}</p>
    <div class="lookup-grid">
      ${kvHtml(t("blockStatCnReach"), `${cnReach}/${cnTotal}`)}
      ${kvHtml(t("blockStatCnTimeout"), `${cnTimeout}/${cnTotal}`)}
      ${kvHtml(t("blockStatGlobalReach"), `${globalReach}/${globalTotal}`)}
      ${kvHtml(t("blockStatGlobalTimeout"), `${globalTimeout}/${globalTotal}`)}
      ${kvHtml(t("blockStatMedianRtt"), medianRtt)}
      ${kvHtml(t("blockStatElapsed"), elapsed)}
    </div>
    <div class="intel-subsection">
      <div class="intel-subhead">
        <span class="intel-subtitle">${escapeHtml(t("blockTableTitle"))}</span>
        <span class="status-chip ${cnReach === 0 && cnTimeout > 0 ? "danger" : "neutral"}">${escapeHtml(`${cnReach}/${cnTotal}`)}</span>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t("blockTableNode"))}</th>
              <th>${escapeHtml(t("blockTableProvider"))}</th>
              <th>${escapeHtml(t("blockTableStatus"))}</th>
              <th>${escapeHtml(t("blockTableRtt"))}</th>
              <th>${escapeHtml(t("blockTableLoss"))}</th>
            </tr>
          </thead>
          <tbody>${rows || noRows}</tbody>
        </table>
      </div>
    </div>
    <p class="card-subtitle" style="line-height:1.8;margin-top:12px">${escapeHtml(t("blockNote"))}</p>
  `;
}

export async function runBlockcheckCurrent(fresh = false) {
  if (running) return;
  const input = document.getElementById("block-input");
  const box = document.getElementById("block-result");
  const button = document.getElementById("btn-block-submit");
  const target = input ? input.value.trim() : "";
  if (!target) {
    showToast(t("blockInvalid"));
    input?.focus();
    return;
  }
  if (!box) return;

  running = true;
  if (button) button.disabled = true;
  box.hidden = false;
  box.className = "lookup-result";
  box.innerHTML = `<div class="is-loading-pulse">${escapeHtml(t("blockLoading"))}</div>`;

  try {
    const res = await fetchWithTimeout(
      `/api/blockcheck?target=${encodeURIComponent(target)}${fresh ? "&fresh=1" : ""}`,
      { cache: "no-store" },
      30000,
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    renderBlockResult(data);
  } catch (e) {
    const message =
      e && (e.name === "AbortError" || /aborted|timeout/i.test(String(e.message || "")))
        ? t("blockTimeout")
        : `${t("blockError")}${String((e && e.message) || e || "")}`;
    box.className = "lookup-result is-error";
    box.textContent = message;
  } finally {
    running = false;
    if (button) button.disabled = false;
  }
}

export function prefillBlockcheckTarget(ip) {
  const input = document.getElementById("block-input");
  if (input && !input.value.trim() && ip) input.value = ip;
}

export function rerenderBlockcheck() {
  if (lastResult) renderBlockResult(lastResult);
}

export function getLastBlockcheck() {
  return lastResult;
}

export function initBlockcheckSection() {
  if (bound) return;
  bound = true;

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
}
