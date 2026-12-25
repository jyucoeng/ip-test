import { json, fetchJson, isIp, isDomain } from "../_lib.js";

function vcardValue(entity, key) {
  const v = entity && entity.vcardArray;
  if (!Array.isArray(v) || !Array.isArray(v[1])) return "";
  for (const item of v[1]) {
    if (Array.isArray(item) && item[0] === key && item[3] != null) {
      const val = item[3];
      if (Array.isArray(val)) return val.filter(Boolean).join(" ");
      return String(val);
    }
  }
  return "";
}

function collectEntities(entities, out = [], depth = 0) {
  if (!Array.isArray(entities) || depth > 4) return out;
  for (const e of entities) {
    if (e && typeof e === "object") {
      out.push(e);
      collectEntities(e.entities, out, depth + 1);
    }
  }
  return out;
}

function normalizeEvents(list) {
  const events = {};
  for (const ev of Array.isArray(list) ? list : []) {
    const action = String((ev && ev.eventAction) || "").toLowerCase();
    const date = ev && ev.eventDate ? String(ev.eventDate).slice(0, 10) : "";
    if (!date) continue;
    if (action === "registration") events.registered = events.registered || date;
    else if (action === "expiration") events.expires = events.expires || date;
    else if (action === "last changed" || action === "last update of rdap database") {
      events.changed = events.changed || date;
    }
  }
  return events;
}

function normalizeRdap(raw, query) {
  const all = collectEntities(raw.entities);
  const byRole = (roles) =>
    all.find((e) => Array.isArray(e.roles) && e.roles.some((r) => roles.includes(String(r).toLowerCase())));

  const registrarEntity = byRole(["registrar"]);
  const registrantEntity = byRole(["registrant"]);
  const abuseEntity = byRole(["abuse"]);
  const orgEntity = registrantEntity || byRole(["administrative", "technical"]) || all[0] || null;

  const registrar = vcardValue(registrarEntity, "fn");
  const orgName = vcardValue(orgEntity, "org") || vcardValue(orgEntity, "fn") || raw.name || "";
  let abuseEmail = vcardValue(abuseEntity, "email");
  if (!abuseEmail) {
    for (const e of all) {
      const mail = vcardValue(e, "email");
      if (mail) {
        abuseEmail = mail;
        break;
      }
    }
  }

  let cidr = "";
  if (Array.isArray(raw.cidr0_cidrs) && raw.cidr0_cidrs.length) {
    const c = raw.cidr0_cidrs[0] || {};
    const prefix = c.v4prefix || c.v6prefix;
    if (prefix) cidr = prefix + "/" + c.length;
  }
  if (!cidr && raw.startAddress && raw.endAddress) {
    cidr = raw.startAddress + " - " + raw.endAddress;
  }

  return {
    name: raw.name || raw.ldhName || query,
    kind: raw.objectClassName || "",
    handle: raw.handle || "",
    country: raw.country || "",
    registrar: registrar || "",
    cidr,
    orgName,
    abuseEmail: abuseEmail || "",
    events: normalizeEvents(raw.events),
    status: Array.isArray(raw.status) ? raw.status : [],
  };
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("target") || "").trim();
  if (!query) return json({ ok: false, error: "缺少 target" }, 400);

  let endpoints;
  if (isIp(query)) {
    endpoints = [
      "https://rdap.org/ip/" + encodeURIComponent(query),
      "https://rdap.arin.net/registry/ip/" + encodeURIComponent(query),
    ];
  } else if (isDomain(query)) {
    endpoints = [
      "https://rdap.org/domain/" + encodeURIComponent(query),
      "https://rdap.verisign.com/com/v1/domain/" + encodeURIComponent(query),
    ];
  } else {
    return json({ ok: false, error: "仅支持 IP 或域名" }, 400);
  }

  // RDAP 失败属于可选的补充信息，不应让浏览器控制台刷 502 / 红字；
  // 上游不可用时静默返回 ok:false，页面按「无 RDAP 数据」展示即可。
  let lastErr = "";
  for (const endpoint of endpoints) {
    try {
      const raw = await fetchJson(
        endpoint,
        { headers: { accept: "application/rdap+json, application/json" } },
        8000,
      );
      if (raw && (raw.ldhName || raw.handle || raw.startAddress)) {
        return json({ ok: true, query, ...normalizeRdap(raw, query) });
      }
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
  }
  return json({ ok: false, error: lastErr || "RDAP 查询失败" }, 200);
}
