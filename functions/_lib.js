// 共享逻辑：出口信息 + IP 体检聚合（Pages Functions 各路由共用）
export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function meInfo(req) {
  const cf = req.cf || {};
  return {
    ip: req.headers.get("cf-connecting-ip") || "",
    country: cf.country || "",
    region: cf.region || "",
    city: cf.city || "",
    latitude: cf.latitude || "",
    longitude: cf.longitude || "",
    asn: cf.asn ? "AS" + cf.asn + (cf.asOrganization ? " " + cf.asOrganization : "") : "",
    colo: cf.colo || "",
    protocol: cf.httpProtocol || "",
    tls: cf.tlsVersion || "",
    timezone: cf.timezone || "",
  };
}

const intelCache = new Map(); // ip -> {t, data}，实例内缓存 10 分钟

export async function intel(target) {
  const hit = intelCache.get(target);
  if (hit && Date.now() - hit.t < 600000) return hit.data;
  let data = null;
  // 主：ip-api.com（免费，含 proxy/hosting/mobile 判断；免费版仅 http）
  try {
    const r = await fetch(
      "http://ip-api.com/json/" + encodeURIComponent(target) +
        "?fields=status,message,country,regionName,city,lat,lon,timezone,isp,org,as,proxy,hosting,mobile,query"
    );
    const d = await r.json();
    if (d.status === "success") {
      const flags = [];
      if (d.hosting) flags.push("机房 IP");
      if (d.proxy) flags.push("代理/VPN");
      if (d.mobile) flags.push("移动网络");
      if (!flags.length) flags.push("疑似住宅宽带");
      data = {
        ok: true, ip: d.query, country: d.country, region: d.regionName, city: d.city,
        latitude: d.lat, longitude: d.lon,
        asn: d.as, isp: d.isp, org: d.org, timezone: d.timezone,
        type: d.hosting ? "机房" : d.mobile ? "移动网络" : "住宅/普通宽带",
        flags,
        risk: d.proxy ? "被标记为代理/VPN，部分站点可能风控" : d.hosting ? "机房 IP，AI/流媒体站点可能限制" : "",
        source: "ip-api.com",
      };
    }
  } catch (e) { /* 落到备用 */ }
  // 备用：ipwho.is（免费 https）
  if (!data) {
    const r = await fetch("https://ipwho.is/" + encodeURIComponent(target));
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "查询失败");
    const conn = d.connection || {};
    const type = conn.type || "";
    data = {
      ok: true, ip: d.ip, country: d.country, region: d.region, city: d.city,
      latitude: d.latitude, longitude: d.longitude,
      asn: conn.asn ? "AS" + conn.asn : "", isp: conn.isp || "", org: conn.org || "",
      timezone: (d.timezone && d.timezone.id) || "",
      type: type || "未知",
      flags: [type ? type : "类型未知"],
      risk: /hosting|vpn|proxy/i.test(type) ? "机房/代理类型，AI/流媒体站点可能限制" : "",
      source: "ipwho.is",
    };
  }
  intelCache.set(target, { t: Date.now(), data });
  return data;
}
