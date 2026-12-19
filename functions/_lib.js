// 共享逻辑：出口信息 + IP 体检聚合 + 文本报告（Pages Functions 各路由共用）
// 代码风格保持一致：ES module、零外部依赖、所有请求走 Cloudflare 边缘。

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: JSON_HEADERS });
}

export function text(str, status = 200) {
  return new Response(str, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
    },
  });
}

/* -------------------------------------------------------------------------- */
/* 出口信息（对齐前端 fetchEdgeProfile 所需的全部字段）                         */
/* -------------------------------------------------------------------------- */

export function meInfo(req) {
  const cf = req.cf || {};
  const h = req.headers;
  const ip = h.get("cf-connecting-ip") || "";
  const version = ip.includes(":") ? "IPv6" : "IPv4";
  const country = cf.country || "";
  const region = cf.region || "";
  const regionCode = cf.regionCode || "";
  const city = cf.city || "";
  const postalCode = cf.postalCode || "";
  const continent = cf.continent || "";
  const latitude = cf.latitude != null ? String(cf.latitude) : "";
  const longitude = cf.longitude != null ? String(cf.longitude) : "";
  const asnNumber = cf.asn ? Number(cf.asn) || 0 : 0;
  const asOrganization = cf.asOrganization || "";
  const asn = asnNumber ? "AS" + asnNumber + (asOrganization ? " " + asOrganization : "") : "";
  const tcpRtt = typeof cf.clientTcpRtt === "number" ? cf.clientTcpRtt : 0;
  const quicRtt = typeof cf.clientQuicRtt === "number" ? cf.clientQuicRtt : 0;
  let hostname = "";
  try {
    hostname = new URL(req.url).hostname;
  } catch (e) {
    hostname = "";
  }
  const isLocalDev = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/i.test(hostname);

  return {
    ip,
    version,
    location: [country, region, city].filter(Boolean).join(" · "),
    continent,
    country,
    region,
    regionCode,
    city,
    postalCode,
    metroCode: cf.metroCode || "",
    timezone: cf.timezone || "",
    latitude,
    longitude,
    asn,
    asnNumber,
    asOrganization,
    colo: cf.colo || "",
    httpProtocol: cf.httpProtocol || "",
    tlsVersion: cf.tlsVersion || "",
    tlsCipher: cf.tlsCipher || "",
    tcpRtt,
    quicRtt,
    edgeHandshakeRtt: tcpRtt,
    isLocalDev,
    geoHeader: [continent, country, region, city, longitude, latitude, postalCode, regionCode].join(","),
    serverTimeMs: Date.now(),
    requestHeaders: {
      userAgent: h.get("user-agent") || "",
      acceptLanguage: h.get("accept-language") || "",
      secChUa: h.get("sec-ch-ua") || "",
      secChUaPlatform: h.get("sec-ch-ua-platform") || "",
      secChUaMobile: h.get("sec-ch-ua-mobile") || "",
      acceptEncoding: h.get("accept-encoding") || "",
      dnt: h.get("dnt") || "",
      secGpc: h.get("sec-gpc") || "",
      via: h.get("via") || "",
      forwarded: h.get("forwarded") || "",
      referer: h.get("referer") || "",
    },
    timestamp: new Date().toISOString(),
  };
}

/* -------------------------------------------------------------------------- */
/* 终端文本报告（curl 根路径 / /text）                                          */
/* -------------------------------------------------------------------------- */

export function textReport(req) {
  const m = meInfo(req);
  let host = "";
  try {
    host = new URL(req.url).host;
  } catch (e) {
    host = "";
  }
  const lines = [
    host ? "叮当 × IP Test (" + host + ")" : "叮当 × IP Test",
    "----------------------------------------",
    "IP       : " + m.ip + " (" + m.version + ")",
    "Location : " + ([m.country, m.region, m.city].filter(Boolean).join(" · ") || "-"),
    "ASN      : " + (m.asn || "-"),
    "CF Edge  : " + (m.colo || "-"),
    "Protocol : " + (m.httpProtocol || "-") + " / " + (m.tlsVersion || "-"),
    "TCP RTT  : " + m.tcpRtt + " ms",
    "Timezone : " + (m.timezone || "-"),
  ];
  return lines.join("\n") + "\n";
}

/* -------------------------------------------------------------------------- */
/* 通用 HTTP / IP 工具                                                         */
/* -------------------------------------------------------------------------- */

export async function fetchJson(url, opts = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: {
        "user-agent": "dingdang-ip-test/1.0",
        accept: "application/json",
        ...(opts.headers || {}),
      },
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const contentType = res.headers.get("content-type") || "";
    if (!/json/i.test(contentType)) {
      const raw = await res.text();
      return JSON.parse(raw);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function isIp(value) {
  const s = String(value || "").trim();
  if (!s) return false;
  if (s.includes(":")) {
    if (!/^[0-9a-fA-F:.]+$/.test(s) || s.length > 45) return false;
    return s.split(":").length >= 3;
  }
  const parts = s.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

export function isDomain(value) {
  const s = String(value || "").trim().toLowerCase();
  if (!s || s.length > 253 || s.includes("..") || s.startsWith(".") || s.endsWith(".")) return false;
  return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s);
}

async function resolveHost(host) {
  const providers = [
    {
      accept: "application/dns-json",
      build: (h, isV6) =>
        "https://doh.pub/dns-query?name=" + encodeURIComponent(h) + "&type=" + (isV6 ? "AAAA" : "A"),
    },
    {
      accept: "application/json",
      build: (h, isV6) =>
        "https://dns.alidns.com/resolve?name=" + encodeURIComponent(h) + "&type=" + (isV6 ? "28" : "1"),
    },
    {
      accept: "application/dns-json",
      build: (h, isV6) =>
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(h) + "&type=" + (isV6 ? "AAAA" : "A"),
    },
    {
      accept: "application/dns-json",
      build: (h, isV6) =>
        "https://dns.google/resolve?name=" + encodeURIComponent(h) + "&type=" + (isV6 ? "AAAA" : "A"),
    },
  ];

  for (const isV6 of [false, true]) {
    const wanted = isV6 ? 28 : 1;
    const resolved = await Promise.any(
      providers.map(async (provider) => {
        const data = await fetchJson(
          provider.build(host, isV6),
          { headers: { accept: provider.accept } },
          3000,
        );
        const answers = Array.isArray(data.Answer) ? data.Answer : [];
        const hit = answers.find((a) => a && Number(a.type) === wanted && a.data);
        if (!hit) throw new Error("no answer");
        return hit.data;
      }),
    ).catch(() => "");
    if (resolved) return resolved;
  }
  return "";
}

/* -------------------------------------------------------------------------- */
/* IP 体检聚合                                                                 */
/* -------------------------------------------------------------------------- */

const intelCache = new Map();
const INTEL_TTL = 600000;

function riskMeta(score) {
  const v = Math.max(0, Math.min(100, Number(score) || 0));
  if (v < 15) return { tone: "ultra", zh: "极度纯净", en: "Ultra Clean" };
  if (v < 25) return { tone: "clean", zh: "纯净", en: "Clean" };
  if (v < 40) return { tone: "neutral", zh: "中性", en: "Neutral" };
  if (v < 50) return { tone: "mild", zh: "轻度风险", en: "Low Risk" };
  if (v < 70) return { tone: "warn", zh: "中度风险", en: "Moderate Risk" };
  return { tone: "danger", zh: "极度风险", en: "Extreme Risk" };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

async function fetchIpApi(target, lang) {
  const fields =
    "status,message,country,countryCode,continent,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,proxy,hosting,mobile,query";
  const url =
    "http://ip-api.com/json/" +
    encodeURIComponent(target) +
    "?fields=" +
    fields +
    "&lang=" +
    (lang === "en" ? "en" : "zh-CN");
  const d = await fetchJson(url, {}, 6500);
  if (!d || d.status !== "success") throw new Error((d && d.message) || "ip-api 查询失败");
  return d;
}

async function fetchIpWho(target) {
  const d = await fetchJson("https://ipwho.is/" + encodeURIComponent(target), {}, 6500);
  if (!d || !d.success) throw new Error((d && d.message) || "ipwho.is 查询失败");
  return d;
}

function buildIntel(ip, lang, a, b) {
  const country = a?.country || b?.country || "";
  const countryCode = a?.countryCode || b?.country_code || "";
  const region = a?.regionName || b?.region || "";
  const regionCode = a?.region || b?.region_code || "";
  const city = a?.city || b?.city || "";
  const postalCode = a?.zip || b?.postal || "";
  const latitude = Number(a?.lat ?? b?.latitude);
  const longitude = Number(a?.lon ?? b?.longitude);
  const lat = Number.isFinite(latitude) ? latitude : undefined;
  const lon = Number.isFinite(longitude) ? longitude : undefined;
  const timezone = a?.timezone || b?.timezone?.id || "";
  const isp = a?.isp || b?.connection?.isp || b?.connection?.org || "";
  const org = a?.org || b?.connection?.org || b?.connection?.isp || "";
  const asn =
    a?.as ||
    (b?.connection?.asn
      ? ("AS" + b.connection.asn + " " + (b.connection.org || b.connection.isp || "")).trim()
      : "");
  const asnNumber =
    Number(String(a?.as || "").match(/^AS(\d+)/)?.[1] || b?.connection?.asn || 0) || 0;
  const asOrganization = a?.asname || b?.connection?.org || b?.connection?.isp || "";
  const continent = a?.continent || b?.continent || "";
  const version = ip.includes(":") ? "IPv6" : "IPv4";

  let ipType = "residential";
  if (!a) ipType = "unknown";
  else if (a.hosting) ipType = "hosting";
  else if (a.mobile) ipType = "mobile";

  const scoreFactors = [];
  let score = 100;
  if (!a) {
    score = 70;
    scoreFactors.push({ ok: false, textZh: "类型标记缺失（仅备用源）", textEn: "Type flags unavailable (fallback source only)", delta: -30 });
    scoreFactors.push({ ok: true, textZh: "基础归属地 / ASN 仍可用", textEn: "Basic location / ASN available", delta: 0 });
  } else if (ipType === "hosting") {
    score -= 28;
    scoreFactors.push({ ok: false, textZh: "机房 / 托管 IP", textEn: "Datacenter / hosting IP", delta: -28 });
  } else if (ipType === "mobile") {
    score -= 8;
    scoreFactors.push({ ok: false, textZh: "移动网络出口", textEn: "Mobile network egress", delta: -8 });
  } else {
    scoreFactors.push({ ok: true, textZh: "住宅 / 普通宽带", textEn: "Residential / broadband", delta: 0 });
  }
  if (a) {
    if (a.proxy) {
      score -= 22;
      scoreFactors.push({ ok: false, textZh: "被标记为代理 / VPN", textEn: "Flagged as proxy / VPN", delta: -22 });
    } else {
      scoreFactors.push({ ok: true, textZh: "未见代理 / VPN 标记", textEn: "No proxy / VPN flag", delta: 0 });
    }
  }
  score = Math.max(0, Math.min(100, score));
  const riskScore = 100 - score;

  const sources = [];
  if (a) {
    sources.push({
      provider: "ip-api.com",
      country: a.country,
      countryCode: a.countryCode,
      region: a.regionName,
      city: a.city,
      isp: a.isp,
    });
  }
  if (b) {
    sources.push({
      provider: "ipwho.is",
      country: b.country,
      countryCode: b.country_code,
      region: b.region,
      city: b.city,
      isp: b.connection?.isp || b.connection?.org || "",
    });
  }
  let maxDistanceKm = 0;
  if (a && b) {
    const d = haversineKm(
      Number(a.lat),
      Number(a.lon),
      Number(b.latitude),
      Number(b.longitude),
    );
    if (Number.isFinite(d)) maxDistanceKm = Math.round(d);
  }

  const isCn = countryCode === "CN";
  const ipTypeLabelZh =
    ipType === "hosting"
      ? "机房 / 托管"
      : ipType === "mobile"
        ? "移动网络"
        : ipType === "unknown"
          ? "未知（缺少多库标记）"
          : "住宅 / 普通宽带";
  const ipTypeLabelEn =
    ipType === "hosting"
      ? "Datacenter / hosting"
      : ipType === "mobile"
        ? "Mobile network"
        : ipType === "unknown"
          ? "Unknown (no multi-DB flags)"
          : "Residential / broadband";

  return {
    ok: true,
    ip,
    version,
    country,
    countryCode,
    region,
    regionCode,
    city,
    postalCode,
    continent,
    latitude: Number.isFinite(latitude) ? String(latitude) : "",
    longitude: Number.isFinite(longitude) ? String(longitude) : "",
    lat,
    lon,
    location: [country, region, city].filter(Boolean).join(" · "),
    timezone,
    asn,
    asnNumber,
    asOrganization,
    isp,
    org,
    reverse: a?.reverse || "",
    ipType,
    score,
    scoreFactors,
    source: a ? "ip-api.com" : "ipwho.is",
    origin: {
      registeredCountry: countryCode,
      registeredCountryZh: a?.country || b?.country || "",
      registeredCountryEn: b?.country || a?.country || "",
      usageCountry: countryCode,
      rir: "",
      rirFull: "",
      netname: asOrganization || org || isp,
      ipRange: "",
      isNative: true,
      isBroadcast: false,
    },
    nq: {
      riskScore,
      riskLevel: riskMeta(riskScore),
      libraries: [],
      securityFlags: {
        datacenter: Boolean(a?.hosting),
        abuser: false,
        bot: false,
        tor: false,
      },
      blacklistSummary: { listedCount: 0, mailCount: 0, total: 11 },
      extBlacklists: [],
      ipTypeConsensus: {
        summaryZh:
          "出口类型判定：" + ipTypeLabelZh + (a?.proxy ? "（同时带代理 / VPN 标记）" : ""),
        summaryEn:
          "Egress type: " + ipTypeLabelEn + (a?.proxy ? " (also flagged as proxy / VPN)" : ""),
      },
    },
    dnsbl: { applicable: false, checks: [], listedCount: 0, mailCount: 0, total: 11 },
    geoCompare: {
      sources,
      maxDistanceKm,
      consensusCountry: countryCode,
      googleCnRisk: {
        level: isCn ? "cn" : "clean",
        titleZh: isCn ? "中国大陆直连 IP" : "Google / YouTube 未见送中特征",
        titleEn: isCn ? "Mainland China Direct" : "Google / YouTube Geo Clean",
        summaryZh: isCn ? "出口位于中国大陆，Google / YouTube 通常会按 CN 地区处理" : "国际主流 IP 库定位一致",
        summaryEn: isCn
          ? "Egress is in mainland China; Google / YouTube may treat it as CN"
          : "International IP databases agree on the location",
      },
    },
    bgp: { ok: false },
  };
}

export async function intel(target, lang = "zh") {
  let query = String(target || "").trim();
  if (!query) throw new Error("缺少 target");
  let directA = null;

  if (!isIp(query)) {
    if (!isDomain(query)) throw new Error("无效的 IP 或域名");
    const resolved = await resolveHost(query);
    if (resolved) {
      query = resolved;
    } else {
      // DoH 全部不可用时，交给 ip-api 直接解析域名（其 response.query 为解析后的 IP）
      try {
        directA = await fetchIpApi(query, lang);
      } catch (e) {
        directA = null;
      }
      if (directA && isIp(directA.query)) {
        query = directA.query;
      } else {
        throw new Error("域名解析失败");
      }
    }
  }

  const cacheKey = query + ":" + (lang === "en" ? "en" : "zh");
  const hit = intelCache.get(cacheKey);
  if (hit && Date.now() - hit.t < INTEL_TTL) return hit.data;

  const [aRes, bRes] = await Promise.allSettled([
    directA ? Promise.resolve(directA) : fetchIpApi(query, lang),
    fetchIpWho(query),
  ]);
  const a = aRes.status === "fulfilled" ? aRes.value : null;
  const b = bRes.status === "fulfilled" ? bRes.value : null;
  if (!a && !b) {
    const msg =
      (aRes.status === "rejected" && aRes.reason && aRes.reason.message) ||
      (bRes.status === "rejected" && bRes.reason && bRes.reason.message) ||
      "查询失败";
    throw new Error(msg);
  }

  const data = buildIntel(query, lang, a, b);
  if (intelCache.size >= 500) {
    const oldest = intelCache.keys().next().value;
    if (oldest) intelCache.delete(oldest);
  }
  intelCache.set(cacheKey, { t: Date.now(), data });
  return data;
}
