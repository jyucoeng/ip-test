export function onRequestGet({ request }) {
  return new Response((request.headers.get("cf-connecting-ip") || "") + "\n", {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
