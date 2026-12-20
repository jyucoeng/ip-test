// IP 墙了没：通过 ping.pe 的中国节点 ICMP 探测目标 IP 是否被墙。
// 流程：取 ping.pe 首页 antiflood Cookie → 取目标页 start_token → 创建 ping 任务 → 轮询结果 → 停止任务。
// 判定：CN_* 节点全部超时且海外节点可达 => blocked；有 CN 可达但另有 CN 超时 => partial；全部可达 => clean。

import { json, isIp, isDomain } from "../_lib.js";

const PINGPE = "https://ping.pe";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CACHE_TTL = 60000;
const POLL_MAX_MS = 7500;
const PING_INTERVAL_S = 2;

// ping.pe 页面中 CN_* 探测节点及其所在地/运营商（2026-12-20 取自结果页 data-* 属性）。
const CN_NODES = [
  { id: "CN_5", location: "China, Chengdu", provider: "Tencent" },
  { id: "CN_10", location: "China, Chongqing", provider: "Tencent" },
  { id: "CN_30", location: "China, Guangzhou", provider: "Tencent" },
  { id: "CN_100", location: "China, Nanjing", provider: "Tencent" },
  { id: "CN_102", location: "China, Jiangsu", provider: "China Telecom" },
  { id: "CN_104", location: "China, Jiangsu", provider: "China Mobile" },
  { id: "CN_105", location: "China, Jiangsu", provider: "China Unicom" },
  { id: "CN_112", location: "China, Lishui", provider: "China Telecom" },
  { id: "CN_113", location: "China, Lishui", provider: "China Unicom" },
  { id: "CN_115", location: "China, Lishui", provider: "China Mobile" },
  { id: "CN_160", location: "China, Qingdao", provider: "Aliyun" },
  { id: "CN_210", location: "China, Shanghai", provider: "Aliyun" },
  { id: "CN_930", location: "China, Shanghai", provider: "Tencent" },
];

const cache = new Map();
const inflight = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function requestText(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    return { res, text };
  } finally {
    clearTimeout(timer);
  }
}

// ping.pe 结果页有几百 KB，start_token 在页面靠前位置（约 23KB）；
// 只读前缀并取消流，避免下载/解析整页，节省 CPU 与流量。
async function readPrefix(res, maxBytes = 120000) {
  if (!res.body || typeof res.body.getReader !== "function") return await res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        bytes += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
      if (/var\s+taskStartToken\s*=\s*"(?:\\.|[^"\\])*"/.test(text)) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch (e) {
      // 忽略取消异常
    }
  }
  return text;
}

function extractJsString(html, name) {
  const re = new RegExp("var\\s+" + name + "\\s*=\\s*(\"(?:\\\\.|[^\"\\\\])*\")");
  const m = String(html).match(re);
  if (!m) return "";
  try {
    return JSON.parse(m[1]);
  } catch (e) {
    return "";
  }
}

async function getAntifloodCookie() {
  const { text } = await requestText(
    PINGPE + "/",
    {
      redirect: "follow",
      headers: {
        "user-agent": UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
    },
    7000,
  );
  const m = text.match(/document\.cookie\s*=\s*["']antiflood=([^;"']+)/);
  if (!m) throw new Error("未能从 ping.pe 获取访问 Cookie");
  return m[1];
}

async function fetchTargetPage(target, cookie) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = PINGPE + "/" + encodeURIComponent(target) + "?browsercheck=ok";
    const res = await fetch(url, {
      redirect: "follow",
      headers: {
        "user-agent": UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
        cookie: "antiflood=" + cookie,
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error("ping.pe 返回 HTTP " + res.status);
    return await readPrefix(res, 120000);
  } finally {
    clearTimeout(timer);
  }
}

function nodeSummary(meta, st) {
  const success = st.success || 0;
  const timeout = st.timeout || 0;
  const completed = success + timeout;
  let status = "unknown";
  if (success > 0) status = "ok";
  else if (timeout > 0) status = "timeout";
  return {
    id: meta.id,
    location: meta.location || "",
    provider: meta.provider || "",
    status,
    success,
    timeout,
    completed,
    lossPct: completed > 0 ? Math.round((timeout / completed) * 100) : null,
    rttMs:
      success > 0 && st.rttCount > 0
        ? Math.round((st.rttSum / st.rttCount) * 10) / 10
        : null,
  };
}

async function runCheck(target, waitUntil) {
  const t0 = Date.now();

  // 1) ping.pe 首页下发 antiflood Cookie，带 Cookie 才能取到目标页的 start_token
  let cookie = await getAntifloodCookie();
  let html = "";
  let lastPageErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      html = await fetchTargetPage(target, cookie);
      if (/var\s+taskStartToken\s*=\s*"(?:\\.|[^"\\])*"/.test(html)) break;
    } catch (e) {
      lastPageErr = e;
    }
    cookie = await getAntifloodCookie();
  }
  if (!/var\s+taskStartToken\s*=\s*"(?:\\.|[^"\\])*"/.test(html)) {
    throw lastPageErr || new Error("ping.pe 页面未返回检测令牌");
  }

  const token = extractJsString(html, "taskStartToken");
  const startQuery = extractJsString(html, "taskStartQuery") || target;
  const startOrigin = extractJsString(html, "taskStartOrigin") || PINGPE;
  if (!token) throw new Error("未获取到 ping.pe 检测令牌");

  const referer = startOrigin + "/" + encodeURIComponent(startQuery);
  const baseHeaders = {
    "user-agent": UA,
    accept: "application/json, text/javascript, */*; q=0.01",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    referer,
    cookie: "antiflood=" + cookie,
    "x-requested-with": "XMLHttpRequest",
  };

  // 2) 创建 ping 任务
  const form = new URLSearchParams({
    query: startQuery,
    interval_s: String(PING_INTERVAL_S),
    dense_mode: "0",
    start_token: token,
  });
  const { res: startRes, text: startText } = await requestText(
    startOrigin + "/ajax_startTask_v1.php",
    {
      method: "POST",
      headers: {
        ...baseHeaders,
        origin: startOrigin,
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      },
      body: form.toString(),
    },
    9000,
  );

  let start = null;
  try {
    start = JSON.parse(startText);
  } catch (e) {
    start = null;
  }
  if (!startRes.ok || !start || !start.ok || !start.data || !start.data.stream_id) {
    throw new Error((start && start.error) || "ping.pe 创建检测任务失败（HTTP " + startRes.status + "）");
  }

  const startData = start.data;
  const streamId = String(startData.stream_id);
  const streamMtrId = startData.stream_id_mtr ? String(startData.stream_id_mtr) : "";
  const pingerCount = Number(startData.pinger_count) || 0;
  const resolved = startData.target_host_resolved || startData.target_host || "";
  const ipv6Mode = Number(startData.ipv6_mode) || 0;

  // 3) 轮询结果：-1000 = 尚无样本（忽略），-2000 = 超时丢包，>=0 = 成功（单位微秒）
  const nodes = new Map();
  const seen = new Set();
  const pollStartedAt = Date.now();

  let polls = 0;
  for (let i = 0; i < 6; i += 1) {
    await sleep(i === 0 ? 1800 : 1200);
    polls += 1;
    try {
      const { text } = await requestText(
        startOrigin +
          "/ajax_getPingResults_v2.php?stream_id=" +
          encodeURIComponent(streamId) +
          "&_=" +
          Date.now(),
        { headers: baseHeaders },
        7000,
      );
      const payload = JSON.parse(text);
      const rows = Array.isArray(payload && payload.data) ? payload.data : [];
      for (const item of rows) {
        const id = item && item.node_id;
        const result = item && item.result;
        if (!id || typeof result !== "number" || result === -1000) continue;
        const sig = id + ":" + (item.timestamp_ms || 0) + ":" + result;
        if (seen.has(sig)) continue;
        seen.add(sig);
        let node = nodes.get(id);
        if (!node) {
          node = { success: 0, timeout: 0, rttSum: 0, rttCount: 0 };
          nodes.set(id, node);
        }
        if (result >= 0) {
          node.success += 1;
          node.rttSum += result / 1000;
          node.rttCount += 1;
        } else if (result === -2000) {
          node.timeout += 1;
        }
      }
    } catch (e) {
      // 单轮轮询失败时继续，直到总时长上限
    }

    const elapsed = Date.now() - pollStartedAt;
    let cnOneSample = true;
    let cnTwoSamples = true;
    for (const meta of CN_NODES) {
      const st = nodes.get(meta.id);
      const got = st ? st.success + st.timeout : 0;
      if (got < 1) cnOneSample = false;
      if (got < 2) cnTwoSamples = false;
    }
    if (cnOneSample && ((cnTwoSamples && elapsed >= 4800) || elapsed >= 5200)) break;
    if (elapsed >= POLL_MAX_MS) break;
  }

  // 4) 停止 ping 与 MTR 任务（后台完成，不阻塞响应）
  const stopPromises = [streamId, streamMtrId]
    .filter(Boolean)
    .map((id) =>
      requestText(
        startOrigin + "/ajax_stopTask.php?stream_id=" + encodeURIComponent(id),
        { headers: baseHeaders },
        2500,
      ).catch(() => {}),
    );
  const allStops = Promise.allSettled(stopPromises);
  if (typeof waitUntil === "function") waitUntil(allStops);

  // 5) 聚合 CN / 海外节点
  const cnNodes = CN_NODES.map((meta) =>
    nodeSummary(
      meta,
      nodes.get(meta.id) || { success: 0, timeout: 0, rttSum: 0, rttCount: 0 },
    ),
  );
  const knownCn = new Set(CN_NODES.map((n) => n.id));
  for (const [id, st] of nodes.entries()) {
    if (id.startsWith("CN_") && !knownCn.has(id)) {
      cnNodes.push(nodeSummary({ id, location: "China", provider: "" }, st));
    }
  }

  const cnMeasuredNodes = cnNodes.filter((n) => n.status !== "unknown");
  const cnMeasured = cnMeasuredNodes.length;
  const cnReachable = cnMeasuredNodes.filter((n) => n.status === "ok").length;
  const cnTimeout = cnMeasuredNodes.filter((n) => n.status === "timeout").length;

  const globalNodes = [];
  for (const [id, st] of nodes.entries()) {
    if (id.startsWith("CN_")) continue;
    const success = st.success || 0;
    const timeout = st.timeout || 0;
    if (success + timeout <= 0) continue;
    globalNodes.push({
      success,
      timeout,
      avgRtt: success > 0 && st.rttCount > 0 ? st.rttSum / st.rttCount : null,
    });
  }
  const globalMeasured = globalNodes.length;
  const globalReachable = globalNodes.filter((g) => g.success > 0).length;
  const globalTimeout = globalNodes.filter((g) => g.success === 0 && g.timeout > 0).length;
  const globalRtts = globalNodes
    .filter((g) => g.success > 0 && Number.isFinite(g.avgRtt))
    .map((g) => g.avgRtt);
  const globalMedianRtt = median(globalRtts);
  const globalTotal = Math.max(
    globalMeasured,
    pingerCount > 0 ? Math.max(0, pingerCount - cnNodes.length) : 0,
  );

  // 6) 判定：中国大陆节点全部 100% 丢包（全部超时）且海外可达 => 被墙（blocked）
  const cnTotal = cnNodes.length;
  const cnUnknown = Math.max(0, cnTotal - cnMeasured);
  const globalReachRatio = globalMeasured > 0 ? globalReachable / globalMeasured : 0;
  const globallyReachableEnough = globalReachable >= 5 && globalReachRatio >= 0.2;
  let verdict = "unknown";
  if (cnReachable > 0) {
    verdict = cnTimeout > 0 || cnUnknown > 0 ? "partial" : "clean";
  } else if (cnTotal > 0 && cnTimeout === cnTotal) {
    verdict = globallyReachableEnough ? "blocked" : "unreachable";
  } else if (cnMeasured === 0 && globalMeasured > 0 && globalReachable === 0) {
    verdict = "unreachable";
  }

  const version = String(resolved).includes(":") ? "IPv6" : ipv6Mode ? "IPv6" : "IPv4";

  return {
    ok: true,
    target,
    resolved,
    version,
    verdict,
    cn: {
      total: cnNodes.length,
      measured: cnMeasured,
      reachable: cnReachable,
      timeout: cnTimeout,
      unknown: cnNodes.length - cnMeasured,
      nodes: cnNodes,
    },
    global: {
      total: globalTotal,
      measured: globalMeasured,
      reachable: globalReachable,
      timeout: globalTimeout,
      unknown: Math.max(0, globalTotal - globalMeasured),
      medianRttMs: typeof globalMedianRtt === "number" ? Math.round(globalMedianRtt * 10) / 10 : null,
    },
    pingerCount,
    elapsedMs: Date.now() - t0,
    checkedAt: new Date().toISOString(),
    source: "ping.pe",
    polls,
  };
}

export async function onRequestGet({ request, waitUntil }) {
  const url = new URL(request.url);
  const raw = (url.searchParams.get("target") || "").trim();
  const fresh = url.searchParams.get("fresh") === "1";
  if (!raw) return json({ ok: false, error: "缺少 target" }, 400);

  const target = raw.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].trim();
  if (!isIp(target) && !isDomain(target)) {
    return json({ ok: false, error: "无效的 IP 或域名" }, 400);
  }

  const key = target.toLowerCase();
  if (!fresh) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_TTL) {
      return json({ ...hit.data, cached: true });
    }
  }

  let job = inflight.get(key);
  if (!job) {
    job = runCheck(target, waitUntil)
      .then((data) => {
        cache.set(key, { t: Date.now(), data });
        return data;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, job);
  }

  try {
    return json(await job);
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e || "检测失败") }, 502);
  }
}
