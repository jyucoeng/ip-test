import { meInfo } from "./_lib.js";
export function onRequestGet({ request }) {
  const m = meInfo(request);
  const lines = [
    "IP       : " + m.ip,
    "Location : " + [m.country, m.region, m.city].filter(Boolean).join(" · "),
    "ASN      : " + m.asn,
    "CF Edge  : " + m.colo,
    "Protocol : " + m.protocol + " / " + m.tls,
    "Timezone : " + m.timezone,
  ];
  return new Response(lines.join("\n") + "\n", {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
