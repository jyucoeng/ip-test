import { json, intel } from "../_lib.js";

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const target = (url.searchParams.get("target") || request.headers.get("cf-connecting-ip") || "").trim();
  const lang = url.searchParams.get("lang") || "zh";
  if (!target) return json({ ok: false, error: "缺少 target" }, 400);
  try {
    return json(await intel(target, lang));
  } catch (e) {
    return json({ ok: false, error: String((e && e.message) || e) }, 502);
  }
}
