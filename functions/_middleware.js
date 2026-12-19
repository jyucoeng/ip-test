import { textReport } from "./_lib.js";

// 浏览器访问 / 返回静态 index.html；curl / wget 等非 HTML 客户端返回终端文本报告
export async function onRequest(context) {
  const { request } = context;
  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return context.next();
  }

  if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
    const accept = request.headers.get("accept") || "";
    if (!accept.includes("text/html")) {
      const body = textReport(request);
      const headers = {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
      };
      if (request.method === "HEAD") {
        headers["content-length"] = String(new TextEncoder().encode(body).length);
        return new Response(null, { status: 200, headers });
      }
      return new Response(body, { status: 200, headers });
    }
  }

  return context.next();
}
