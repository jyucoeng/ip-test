import { json, fetchJson, isIp, intel } from "../_lib.js";

const BATCH_FIELDS =
  "status,message,query,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,proxy,hosting,mobile";

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") || "zh";
  const raw = (url.searchParams.get("ips") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 15);
  const ips = raw.filter(isIp);
  if (!ips.length) return json({ ok: true, results: {} });

  let results = null;
  try {
    const list = await fetchJson(
      "http://ip-api.com/batch?fields=" + BATCH_FIELDS + "&lang=" + (lang === "en" ? "en" : "zh-CN"),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ips),
      },
      8000,
    );
    if (Array.isArray(list)) {
      results = {};
      for (const d of list) {
        const key = d && (d.query || "");
        if (!key) continue;
        if (d.status === "success") {
          const lat = Number(d.lat);
          const lon = Number(d.lon);
          results[key] = {
            ok: true,
            ip: key,
            country: d.country || "",
            countryCode: d.countryCode || "",
            region: d.regionName || "",
            regionCode: d.region || "",
            city: d.city || "",
            postalCode: d.zip || "",
            latitude: d.lat != null ? String(d.lat) : "",
            longitude: d.lon != null ? String(d.lon) : "",
            lat: Number.isFinite(lat) ? lat : undefined,
            lon: Number.isFinite(lon) ? lon : undefined,
            timezone: d.timezone || "",
            isp: d.isp || "",
            org: d.org || "",
            asn: d.as || "",
            location: [d.countryCode, d.regionName, d.city].filter(Boolean).join(" · "),
          };
        } else {
          results[key] = { ok: false, error: d.message || "查询失败" };
        }
      }
    }
  } catch (e) {
    results = null;
  }

  // 批量接口不可用时逐个回退（最多 15 个，控制在子请求限额内）
  if (!results) {
    const settled = await Promise.allSettled(ips.map((ip) => intel(ip, lang)));
    results = {};
    settled.forEach((item, idx) => {
      const ip = ips[idx];
      if (item.status === "fulfilled") {
        const d = item.value;
        results[ip] = {
          ok: true,
          ip: d.ip,
          country: d.country,
          countryCode: d.countryCode,
          region: d.region,
          regionCode: d.regionCode,
          city: d.city,
          latitude: d.latitude,
          longitude: d.longitude,
          lat: d.lat,
          lon: d.lon,
          timezone: d.timezone,
          isp: d.isp,
          org: d.org,
          asn: d.asn,
          location: d.location,
        };
      } else {
        results[ip] = { ok: false, error: String((item.reason && item.reason.message) || item.reason || "查询失败") };
      }
    });
  }

  return json({ ok: true, results });
}
