import { json, intel } from "../_lib.js";

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const target = (url.searchParams.get("target") || "").trim();
  const lang = url.searchParams.get("lang") || "zh";
  if (!target) return json({ ok: false, error: "缺少 target" }, 400);
  try {
    const data = await intel(target, lang);
    return json({ ...data, countryName: data.country });
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
}
