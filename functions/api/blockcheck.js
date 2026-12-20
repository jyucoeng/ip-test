// IP 墙了没：通过 ping.pe 的中国节点 ICMP 探测目标 IP 是否被墙。
// 支持命令：ping / ping6 / tcp（port 别名）/ tcp6 / chart / chart6 / mtr / mtr6 / dig。
// 流程：取 ping.pe 首页 antiflood Cookie → 取对应命令页 start_token → 创建任务 → 轮询结果 → 停止任务。
// 判定：CN_* 节点全部超时且海外节点可达 => blocked；有 CN 可达但另有 CN 超时 => partial；全部可达 => clean。
// MTR 结果首次返回约 20–25 秒，采用「起任务 → 前端按节点轮询 → 停止」两段式接口。

import { json, isIp, isDomain } from "../_lib.js";

const PINGPE = "https://ping.pe";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CACHE_TTL = 60000;
const POLL_MAX_MS = 7500;
const DEFAULT_PING_INTERVAL_S = 5;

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

// 各命令对应的 ping.pe 子域页面与结果模式。
const COMMANDS = {
  ping: { host: "ping.pe", mode: "ping" },
  ping6: { host: "ping6.ping.pe", mode: "ping" },
  chart: { host: "chart.ping.pe", mode: "ping" },
  chart6: { host: "chart6.ping.pe", mode: "ping" },
  tcp: { host: "tcp.ping.pe", mode: "tcp" },
  tcp6: { host: "tcp6.ping.pe", mode: "tcp" },
  mtr: { host: "mtr.ping.pe", mode: "mtr" },
  mtr6: { host: "mtr6.ping.pe", mode: "mtr" },
  dig: { host: "dig.ping.pe", mode: "dns" },
  bgp: { host: "bgp.ping.pe", mode: "bgp" },
};
const COMMAND_ALIASES = { port: "tcp" };
const DIG_TYPES = new Set(["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "CAA", "SOA"]);
const ALLOWED_POLL_ORIGINS = new Set(Object.values(COMMANDS).map((def) => "https://" + def.host));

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

function htmlDecode(value) {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

// ping.pe 的 result_text 是带颜色/链接的 HTML；统一转成可安全放进 <pre> 的纯文本。
function htmlToText(html) {
  return htmlDecode(
    String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(div|p|tr|li|pre)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseNodeMetaMap(html) {
  const map = new Map();
  const re = /<tr\b[^>]*\bid=['"]ping-([^'"]+)-tr['"][^>]*>/g;
  let m;
  while ((m = re.exec(String(html || "")))) {
    const tag = m[0];
    const id = m[1];
    const loc = tag.match(/\bdata-location=['"]([^'"]*)['"]/);
    const prov = tag.match(/\bdata-provider=['"]([^'"]*)['"]/);
    map.set(id, {
      id,
      location: htmlDecode(loc ? loc[1] : "").trim(),
      provider: htmlDecode(prov ? prov[1] : "").trim(),
    });
  }
  return map;
}

function parseTargetContext(html, fallbackTarget, resolved) {
  const m = String(html || "").match(/<p>\s*Probing[\s\S]*?<\/p>/i);
  const text = m ? htmlToText(m[0]).replace(/^Probing\s*/i, "").replace(/\s+/g, " ").trim() : "";
  const segs = text ? text.split(/\s*[–—]\s*/) : [];
  const mid = segs[1] || "";
  const tail = segs[2] || "";
  const asnMatch = mid.match(/\bAS\d+\b/);
  const asn = asnMatch ? asnMatch[0] : "";
  const allocation = asnMatch ? mid.slice(0, asnMatch.index).trim() : "";
  const asName = asnMatch ? mid.slice(asnMatch.index + asnMatch[0].length).trim() : "";
  let country = tail;
  let tag = "";
  const tagMatch = tail.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
  if (tagMatch) {
    country = tagMatch[1].trim();
    tag = tagMatch[2].trim();
  }
  const recordTarget = resolved || fallbackTarget || "";
  return {
    line: text,
    target: segs[0] || fallbackTarget || "",
    allocation,
    asn,
    asName,
    country,
    tag,
    recordsUrl: recordTarget ? "https://records.ping.pe/" + encodeURIComponent(recordTarget) : "",
    asnUrl: asn ? "https://records.ping.pe/" + asn : "",
  };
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

// 拉取 ping.pe 任意命令页（含子域）的完整 HTML：token 在页面靠前，但节点元数据在表格行里，需整页解析。
async function fetchPageHtml(pageUrl, cookie) {
  const url = pageUrl + (pageUrl.includes("?") ? "&" : "?") + "browsercheck=ok";
  const { res, text } = await requestText(
    url,
    {
      redirect: "follow",
      headers: {
        "user-agent": UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
        cookie: "antiflood=" + cookie,
      },
    },
    12000,
  );
  if (!res.ok) throw new Error("ping.pe 返回 HTTP " + res.status);
  return text;
}

function splitHostPort(subject, defaultPort = 80) {
  const s = String(subject || "").trim();
  let host = s;
  let port = defaultPort;
  const m6 = s.match(/^\[([^\]]+)\]:(\d{1,5})$/);
  if (m6) {
    host = m6[1];
    port = Number(m6[2]);
  } else {
    const m4 = s.match(/^([^:]+):(\d{1,5})$/);
    if (m4) {
      host = m4[1];
      port = Number(m4[2]);
    }
  }
  return { host, port };
}

function looksLikeHostPort(subject) {
  const s = String(subject || "").trim();
  if (/^\[[^\]]+\]:\d{1,5}$/.test(s)) return true;
  const m = s.match(/^([^:]+):(\d{1,5})$/);
  return Boolean(m && (isIp(m[1]) || isDomain(m[1])));
}

// 统一解析用户输入：显式命令（ping6 / tcp / mtr / chart / dig / bgp / port…）或裸 IP/域名（默认 ping；host:port 默认 tcp）。
function parseBlockQuery(raw, forcedCmd = "") {
  const text = String(raw || "").trim();
  if (!text) return { ok: false, error: "缺少 target" };

  let command = "";
  let subject = text;
  const cmdMatch = text.match(/^([A-Za-z0-9]+)\s+([\s\S]+)$/);
  if (cmdMatch) {
    const token = cmdMatch[1].toLowerCase();
    if (COMMANDS[token] || COMMAND_ALIASES[token]) {
      command = COMMAND_ALIASES[token] || token;
      subject = cmdMatch[2].trim();
    }
  }

  if (forcedCmd) {
    let fc = String(forcedCmd).toLowerCase();
    if (COMMAND_ALIASES[fc]) fc = COMMAND_ALIASES[fc];
    if (!COMMANDS[fc]) return { ok: false, error: "不支持的命令" };
    command = fc;
  }
  if (!command) {
    command = looksLikeHostPort(subject) ? "tcp" : "ping";
  }
  const def = COMMANDS[command];
  if (!def) return { ok: false, error: "不支持的命令" };

  const parsed = {
    ok: true,
    raw: text,
    command,
    mode: def.mode,
    forcedSix: /6$/.test(command),
    subject,
    host: "",
    port: null,
    dnsType: "",
    nameserver: "",
  };

  if (command === "bgp") {
    const value = subject.replace(/^https?:\/\//i, "").trim();
    if (!isIp(value) && !isDomain(value) && !/^[0-9a-f:.]+\/\d{1,3}$/i.test(value)) {
      return { ok: false, error: "无效的 IP / 域名 / 网段" };
    }
    parsed.subject = value;
    parsed.host = value;
    parsed.pageUrl = `https://${def.host}/${value}`;
    parsed.url = `https://bgp.ping.pe/${value}`;
    return parsed;
  }

  if (command === "dig") {
    const parts = subject.split(":");
    const host = (parts[0] || "").trim();
    const type = (parts[1] || "A").trim().toUpperCase() || "A";
    const nameserver = (parts.slice(2).join(":") || "8.8.8.8").trim() || "8.8.8.8";
    if (!isIp(host) && !isDomain(host)) return { ok: false, error: "无效的 dig 主机名" };
    if (!DIG_TYPES.has(type)) return { ok: false, error: "不支持的 DNS 类型（支持 A/AAAA/CNAME/TXT/MX/NS/PTR/CAA/SOA）" };
    if (!isIp(nameserver) && !isDomain(nameserver)) return { ok: false, error: "无效的 DNS 服务器" };
    parsed.host = host;
    parsed.dnsType = type;
    parsed.nameserver = nameserver;
    parsed.subject = `${host}:${type}:${nameserver}`;
    parsed.pageUrl = `https://${def.host}/${parsed.subject}`;
    return parsed;
  }

  if (command === "tcp" || command === "tcp6") {
    const { host, port } = splitHostPort(subject, 80);
    if (!isIp(host) && !isDomain(host)) return { ok: false, error: "无效的 IP 或域名" };
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, error: "端口需为 1–65535" };
    }
    parsed.host = host;
    parsed.port = port;
    parsed.subject = host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
    parsed.pageUrl = `https://${def.host}/${parsed.subject}`;
    return parsed;
  }

  // ping / ping6 / chart / chart6 / mtr / mtr6
  const host = subject.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].trim();
  if (!isIp(host) && !isDomain(host)) return { ok: false, error: "无效的 IP 或域名" };
  parsed.host = host;
  parsed.subject = host;
  parsed.pageUrl = `https://${def.host}/${host}`;
  return parsed;
}

function emptyNodeState() {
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

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function nodeSummary(meta, st) {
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
    const variance = (st.sumSq || 0) / rttCount - avg * avg;
    stdev = Math.sqrt(Math.max(0, variance));
  }
  return {
    id: meta.id,
    location: meta.location || "",
    provider: meta.provider || "",
    status,
    success,
    timeout,
    completed,
    sent: completed,
    lossPct: completed > 0 ? round1((timeout / completed) * 100) : null,
    lastRttMs: typeof st.lastRtt === "number" ? round3(st.lastRtt) : null,
    avgRttMs: avg !== null ? round2(avg) : null,
    bestRttMs: typeof st.best === "number" ? round3(st.best) : null,
    worstRttMs: typeof st.worst === "number" ? round3(st.worst) : null,
    stdevMs: stdev !== null ? round2(stdev) : null,
    rttMs: avg !== null ? round2(avg) : null,
    samples: Array.isArray(st.samples) ? st.samples.slice(-80) : [],
    text: st.text || "",
  };
}

async function fetchPageAndToken(parsed) {
  let cookie = await getAntifloodCookie();
  let html = "";
  let lastPageErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      html = await fetchPageHtml(parsed.pageUrl, cookie);
      if (extractJsString(html, "taskStartToken")) break;
    } catch (e) {
      lastPageErr = e;
    }
    cookie = await getAntifloodCookie();
  }
  const token = extractJsString(html, "taskStartToken");
  if (!token) throw lastPageErr || new Error("ping.pe 页面未返回检测令牌");
  const startQuery = extractJsString(html, "taskStartQuery") || parsed.subject;
  const startOrigin = extractJsString(html, "taskStartOrigin") || new URL(parsed.pageUrl).origin;
  return { html, cookie, token, startQuery, startOrigin };
}

async function startTask(parsed, { interval_s, dense_mode }) {
  const page = await fetchPageAndToken(parsed);
  const referer = parsed.pageUrl;
  const baseHeaders = {
    "user-agent": UA,
    accept: "application/json, text/javascript, */*; q=0.01",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    referer,
    cookie: "antiflood=" + page.cookie,
    "x-requested-with": "XMLHttpRequest",
  };
  const form = new URLSearchParams({
    query: page.startQuery,
    interval_s: String(interval_s),
    dense_mode: String(dense_mode),
    start_token: page.token,
  });
  const { res: startRes, text: startText } = await requestText(
    page.startOrigin + "/ajax_startTask_v1.php",
    {
      method: "POST",
      headers: {
        ...baseHeaders,
        origin: page.startOrigin,
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      },
      body: form.toString(),
    },
    10000,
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
  return { page, baseHeaders, start };
}

function collectNodeStats(nodes, metaMap, parsed) {
  const empty = emptyNodeState();
  const cnNodes = CN_NODES.map((meta) => {
    const actual = metaMap.get(meta.id);
    return nodeSummary(
      {
        id: meta.id,
        location: (actual && actual.location) || meta.location,
        provider: (actual && actual.provider) || meta.provider,
      },
      nodes.get(meta.id) || empty,
    );
  });
  const knownCn = new Set(CN_NODES.map((n) => n.id));
  for (const [id, st] of nodes.entries()) {
    if (id.startsWith("CN_") && !knownCn.has(id)) {
      const actual = metaMap.get(id) || { id, location: "China", provider: "" };
      cnNodes.push(nodeSummary(actual, st));
    }
  }

  const globalIds = [];
  const seenGlobal = new Set();
  for (const id of metaMap.keys()) {
    if (!id.startsWith("CN_") && !seenGlobal.has(id)) {
      seenGlobal.add(id);
      globalIds.push(id);
    }
  }
  for (const id of nodes.keys()) {
    if (!id.startsWith("CN_") && !seenGlobal.has(id)) {
      seenGlobal.add(id);
      globalIds.push(id);
    }
  }
  const globalNodes = globalIds.map((id) => {
    const actual = metaMap.get(id) || { id, location: "", provider: "" };
    return nodeSummary(actual, nodes.get(id) || empty);
  });

  const cnMeasuredNodes = cnNodes.filter((n) => n.status !== "unknown");
  const cnMeasured = cnMeasuredNodes.length;
  const cnReachable = cnMeasuredNodes.filter((n) => n.status === "ok").length;
  const cnTimeout = cnMeasuredNodes.filter((n) => n.status === "timeout").length;

  const globalMeasuredNodes = globalNodes.filter((n) => n.status !== "unknown");
  const globalMeasured = globalMeasuredNodes.length;
  const globalReachable = globalNodes.filter((n) => n.success > 0).length;
  const globalTimeout = globalNodes.filter((n) => n.status === "timeout").length;
  const globalRtts = globalNodes
    .filter((n) => n.success > 0 && typeof n.avgRttMs === "number")
    .map((n) => n.avgRttMs);
  const globalMedianRtt = median(globalRtts);

  return {
    cnNodes,
    globalNodes,
    cnMeasured,
    cnReachable,
    cnTimeout,
    globalMeasured,
    globalReachable,
    globalTimeout,
    globalMedianRtt,
    cnUnknown: Math.max(0, cnNodes.length - cnMeasured),
  };
}

async function runCheck(parsed, waitUntil, { interval_s = DEFAULT_PING_INTERVAL_S, dense_mode = 0 } = {}) {
  const t0 = Date.now();
  const { page, baseHeaders, start } = await startTask(parsed, { interval_s, dense_mode });
  const startData = start.data;
  const streamId = String(startData.stream_id);
  const streamMtrId = startData.stream_id_mtr ? String(startData.stream_id_mtr) : "";
  const pingerCount = Number(startData.pinger_count) || 0;
  const resolved = startData.target_host_resolved || startData.target_host || parsed.host || parsed.subject;
  const ipv6Mode = Number(startData.ipv6_mode) || 0;

  // 轮询：-1000 = 尚无样本（忽略），-2000 = 超时丢包，>=0 = 成功（ping 单位为微秒；dig 为结果文本）
  const nodes = new Map();
  const seen = new Set();
  const pollStartedAt = Date.now();
  let polls = 0;

  for (let i = 0; i < 6; i += 1) {
    await sleep(i === 0 ? 1800 : 1200);
    polls += 1;
    try {
      const { text } = await requestText(
        page.startOrigin +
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
        const sig =
          id +
          ":" +
          (item.timestamp_ms || 0) +
          ":" +
          result +
          ":" +
          (item.result_text ? String(item.result_text).length : 0);
        if (seen.has(sig)) continue;
        seen.add(sig);
        let node = nodes.get(id);
        if (!node) {
          node = emptyNodeState();
          nodes.set(id, node);
        }
        if (parsed.mode === "tcp") {
          // ping.pe tcp 结果：0 = 成功（无延迟样本），1/负数 = 失败，>1 = 成功且耗时（微秒）。
          if (result === 1 || result < 0) {
            node.timeout += 1;
            node.lastRtt = null;
            node.samples.push(null);
            if (node.samples.length > 80) node.samples.shift();
          } else {
            node.success += 1;
            if (result > 1) {
              const ms = result / 1000;
              node.rttSum += ms;
              node.rttCount += 1;
              node.sumSq += ms * ms;
              if (node.best === null || ms < node.best) node.best = ms;
              if (node.worst === null || ms > node.worst) node.worst = ms;
              node.lastRtt = ms;
              node.samples.push(round2(ms));
              if (node.samples.length > 80) node.samples.shift();
            } else {
              node.lastRtt = null;
            }
          }
        } else if (result >= 0) {
          node.success += 1;
          if (parsed.mode === "dns") {
            if (item.result_text) node.text = htmlToText(item.result_text);
          } else {
            const ms = result / 1000;
            node.rttSum += ms;
            node.rttCount += 1;
            node.sumSq += ms * ms;
            if (node.best === null || ms < node.best) node.best = ms;
            if (node.worst === null || ms > node.worst) node.worst = ms;
            node.lastRtt = ms;
            node.samples.push(round2(ms));
            if (node.samples.length > 80) node.samples.shift();
          }
        } else if (result === -2000) {
          node.timeout += 1;
          node.lastRtt = null;
          if (parsed.mode !== "dns") {
            node.samples.push(null);
            if (node.samples.length > 80) node.samples.shift();
          }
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

  // 旧的一次性接口：轮询结束即停主任务与 MTR 流（长任务走 action=start + pingPoll）
  const stopPromises = [streamId, streamMtrId]
    .filter(Boolean)
    .map((id) =>
      requestText(
        page.startOrigin + "/ajax_stopTask.php?stream_id=" + encodeURIComponent(id),
        { headers: baseHeaders },
        2500,
      ).catch(() => {}),
    );
  const allStops = Promise.allSettled(stopPromises);
  if (typeof waitUntil === "function") waitUntil(allStops);

  const metaMap = parseNodeMetaMap(page.html);
  const stats = collectNodeStats(nodes, metaMap, parsed);

  let verdict = "unknown";
  if (parsed.mode === "dns") {
    verdict = "dns";
  } else {
    const cnTotal = stats.cnNodes.length;
    const cnReachable = stats.cnReachable;
    const cnTimeout = stats.cnTimeout;
    const cnUnknown = stats.cnUnknown;
    const cnMeasured = stats.cnMeasured;
    const globalMeasured = stats.globalMeasured;
    const globalReachable = stats.globalReachable;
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

  const version =
    parsed.forcedSix || String(resolved).includes(":") || ipv6Mode ? "IPv6" : "IPv4";
  const context = parseTargetContext(page.html, parsed.host, resolved);
  const globalTotal = Math.max(
    stats.globalNodes.length,
    pingerCount > 0 ? Math.max(0, pingerCount - stats.cnNodes.length) : 0,
  );

  return {
    ok: true,
    mode: parsed.mode,
    command: parsed.command,
    query: parsed.raw,
    target: parsed.host || parsed.subject,
    subject: parsed.subject,
    port: parsed.port,
    resolved,
    version,
    verdict,
    context,
    dns:
      parsed.mode === "dns"
        ? {
            host: parsed.host,
            type: parsed.dnsType,
            nameserver: parsed.nameserver,
            targetType: startData.target_type || parsed.dnsType,
            targetNameserver: startData.target_nameserver || parsed.nameserver,
          }
        : null,
    cn: {
      total: stats.cnNodes.length,
      measured: stats.cnMeasured,
      reachable: stats.cnReachable,
      timeout: stats.cnTimeout,
      unknown: stats.cnUnknown,
      nodes: stats.cnNodes,
    },
    global: {
      total: globalTotal,
      measured: stats.globalMeasured,
      reachable: stats.globalReachable,
      timeout: stats.globalTimeout,
      unknown: Math.max(0, globalTotal - stats.globalMeasured),
      medianRttMs:
        typeof stats.globalMedianRtt === "number" ? round1(stats.globalMedianRtt) : null,
      nodes: stats.globalNodes,
    },
    mtrStream: null,
    pingerCount,
    elapsedMs: Date.now() - t0,
    checkedAt: new Date().toISOString(),
    source: "ping.pe",
    polls,
    intervalS: interval_s,
    denseMode: dense_mode,
  };
}

async function startMtrSession(parsed) {
  const { page, start } = await startTask(parsed, {
    interval_s: DEFAULT_PING_INTERVAL_S,
    dense_mode: 0,
  });
  const startData = start.data || {};
  const streamId = String(startData.stream_id || "");
  if (!streamId) throw new Error("ping.pe 未返回 MTR stream_id");
  const metaMap = parseNodeMetaMap(page.html);
  const nodesMeta = {};
  for (const [id, meta] of metaMap.entries()) {
    nodesMeta[id] = { location: meta.location, provider: meta.provider };
  }
  const origin = new URL(page.startOrigin || parsed.pageUrl).origin;
  const resolved =
    startData.target_host_resolved || startData.target_host || parsed.host || parsed.subject;
  const context = parseTargetContext(page.html, parsed.host, resolved);
  const version =
    parsed.forcedSix || String(resolved).includes(":") || Number(startData.ipv6_mode) ? "IPv6" : "IPv4";
  return {
    ok: true,
    mode: "mtr",
    command: parsed.command,
    query: parsed.raw,
    target: parsed.host || parsed.subject,
    resolved,
    version,
    verdict: "mtr",
    context,
    mtr: {
      streamId,
      origin,
      pageUrl: parsed.pageUrl,
      nodesMeta,
      startedAt: Date.now(),
    },
    elapsedMs: 0,
    checkedAt: new Date().toISOString(),
    source: "ping.pe",
    intervalS: DEFAULT_PING_INTERVAL_S,
    denseMode: 0,
  };
}

async function handleStart(parsed, { interval_s = DEFAULT_PING_INTERVAL_S, dense_mode = 0 } = {}) {
  if (parsed.mode === "mtr") return startMtrSession(parsed);
  const { page, start } = await startTask(parsed, { interval_s, dense_mode });
  const startData = start.data || {};
  const streamId = String(startData.stream_id || "");
  if (!streamId) throw new Error("ping.pe 未返回 stream_id");
  const streamMtrId = startData.stream_id_mtr ? String(startData.stream_id_mtr) : "";
  const pingerCount = Number(startData.pinger_count) || 0;
  const resolved =
    startData.target_host_resolved || startData.target_host || parsed.host || parsed.subject;
  const ipv6Mode = Number(startData.ipv6_mode) || 0;
  const version =
    parsed.forcedSix || String(resolved).includes(":") || ipv6Mode ? "IPv6" : "IPv4";
  const metaMap = parseNodeMetaMap(page.html);
  let nodes = [...metaMap.values()].map((meta) => ({
    id: meta.id,
    location: meta.location,
    provider: meta.provider,
  }));
  if (!nodes.length) {
    nodes = CN_NODES.map((n) => ({ id: n.id, location: n.location, provider: n.provider }));
  }
  const context = parseTargetContext(page.html, parsed.host, resolved);
  const origin = new URL(page.startOrigin || parsed.pageUrl).origin;
  return {
    ok: true,
    live: true,
    mode: parsed.mode,
    command: parsed.command,
    query: parsed.raw,
    target: parsed.host || parsed.subject,
    subject: parsed.subject,
    port: parsed.port,
    resolved,
    version,
    verdict: parsed.mode === "dns" ? "dns" : "unknown",
    context,
    dns:
      parsed.mode === "dns"
        ? {
            host: parsed.host,
            type: parsed.dnsType,
            nameserver: parsed.nameserver,
            targetType: startData.target_type || parsed.dnsType,
            targetNameserver: startData.target_nameserver || parsed.nameserver,
          }
        : null,
    streamId,
    origin,
    mtrStream: streamMtrId
      ? { streamId: streamMtrId, origin }
      : null,
    nodes,
    pingerCount,
    intervalS: interval_s,
    denseMode: dense_mode,
    startedAt: Date.now(),
    checkedAt: new Date().toISOString(),
    source: "ping.pe",
  };
}

async function handlePingPoll(url) {
  const stream = (url.searchParams.get("stream") || "").trim();
  if (!/^\d{5,25}$/.test(stream)) return json({ ok: false, error: "无效的 stream" }, 400);
  const origin = normalizeMtrOrigin(url.searchParams.get("origin"));
  if (!origin) return json({ ok: false, error: "无效的 origin" }, 400);
  try {
    const { text } = await requestText(
      origin + "/ajax_getPingResults_v2.php?stream_id=" + encodeURIComponent(stream) + "&_=" + Date.now(),
      {
        headers: {
          "user-agent": UA,
          accept: "application/json, text/javascript, */*; q=0.01",
          referer: origin + "/",
          "x-requested-with": "XMLHttpRequest",
        },
      },
      9000,
    );
    const payload = JSON.parse(text);
    const rows = (Array.isArray(payload && payload.data) ? payload.data : []).map((item) => {
      const row = {
        node_id: item && item.node_id,
        timestamp_ms: Number(item && item.timestamp_ms) || 0,
        result: item && item.result,
      };
      if (item && item.result_text) row.text = htmlToText(item.result_text);
      return row;
    });
    const state = (payload && payload.state) || {};
    return json({ ok: true, rows, pending: Number(state.outstandingNodeCount) || 0 });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e || "轮询失败") }, 502);
  }
}

function normalizeMtrOrigin(value) {
  try {
    const u = new URL(String(value || ""));
    if (ALLOWED_POLL_ORIGINS.has(u.origin)) return u.origin;
  } catch (e) {
    // 忽略非法 URL
  }
  return "";
}

async function handleMtrPoll(url) {
  const stream = (url.searchParams.get("stream") || "").trim();
  if (!/^\d{5,25}$/.test(stream)) return json({ ok: false, error: "无效的 MTR stream" }, 400);
  const origin = normalizeMtrOrigin(url.searchParams.get("origin"));
  if (!origin) return json({ ok: false, error: "无效的 MTR origin" }, 400);
  const node = (url.searchParams.get("node") || "").trim();
  try {
    const { text } = await requestText(
      origin + "/ajax_getPingResults_v2.php?stream_id=" + encodeURIComponent(stream) + "&_=" + Date.now(),
      {
        headers: {
          "user-agent": UA,
          accept: "application/json, text/javascript, */*; q=0.01",
          referer: origin + "/",
          "x-requested-with": "XMLHttpRequest",
        },
      },
      8000,
    );
    const payload = JSON.parse(text);
    const rows = Array.isArray(payload && payload.data) ? payload.data : [];
    const byNode = new Map();
    for (const item of rows) {
      if (!item || !item.node_id || !item.result_text) continue;
      if (node && item.node_id !== node) continue;
      byNode.set(String(item.node_id), {
        id: String(item.node_id),
        ts: Number(item.timestamp_ms) || 0,
        text: htmlToText(item.result_text),
      });
    }
    const state = payload && payload.state ? payload.state : {};
    const pending = Number(state.outstandingNodeCount) || 0;
    return json({ ok: true, node, rows: [...byNode.values()], pending });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e || "MTR 轮询失败") }, 502);
  }
}

async function handleMtrStop(url) {
  const stream = (url.searchParams.get("stream") || "").trim();
  if (!/^\d{5,25}$/.test(stream)) return json({ ok: false, error: "无效的 MTR stream" }, 400);
  const origin = normalizeMtrOrigin(url.searchParams.get("origin"));
  if (!origin) return json({ ok: false, error: "无效的 MTR origin" }, 400);
  try {
    await requestText(
      origin + "/ajax_stopTask.php?stream_id=" + encodeURIComponent(stream),
      { headers: { "user-agent": UA } },
      3000,
    );
  } catch (e) {
    // 停止失败不影响前端展示
  }
  return json({ ok: true });
}

export async function onRequestGet({ request, waitUntil }) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "";
  if (action === "mtrPoll") return handleMtrPoll(url);
  if (action === "mtrStop") return handleMtrStop(url);
  if (action === "taskStop") return handleMtrStop(url);
  if (action === "pingPoll") return handlePingPoll(url);

  const raw = url.searchParams.get("target") || "";
  const forcedCmd = url.searchParams.get("cmd") || "";
  const parsed = parseBlockQuery(raw, forcedCmd);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  if (parsed.mode === "bgp") {
    return json({
      ok: true,
      mode: "bgp",
      command: "bgp",
      query: parsed.raw,
      target: parsed.subject,
      url: parsed.url,
    });
  }

  if (parsed.mode === "mtr") {
    try {
      return json(await startMtrSession(parsed));
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e || "MTR 启动失败") }, 502);
    }
  }

  const rawInterval = Number(url.searchParams.get("interval"));
  const interval_s = Number.isFinite(rawInterval)
    ? Math.min(60, Math.max(2, Math.round(rawInterval)))
    : DEFAULT_PING_INTERVAL_S;
  const dense_mode = url.searchParams.get("dense") === "1" ? 1 : 0;

  if (action === "start") {
    try {
      return json(await handleStart(parsed, { interval_s, dense_mode }));
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e || "启动失败") }, 502);
    }
  }

  const fresh = url.searchParams.get("fresh") === "1";
  const key = parsed.command + "|" + parsed.subject.toLowerCase() + "|" + interval_s + "|" + dense_mode;

  if (!fresh) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_TTL) {
      return json({ ...hit.data, cached: true, mtrStream: null });
    }
  }

  let job = inflight.get(key);
  if (!job) {
    job = runCheck(parsed, waitUntil, { interval_s, dense_mode })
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
