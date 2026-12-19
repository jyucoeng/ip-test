import { json, fetchJson } from "../_lib.js";

// 26 家官方服务状态（全部为 Statuspage /api/v2 标准接口）
const SERVICES = [
  // AI
  { id: "openai", name: "OpenAI", description: "ChatGPT / OpenAI API", icon: "openai", category: "ai", api: "https://status.openai.com/api/v2/status.json", url: "https://status.openai.com/" },
  { id: "anthropic", name: "Anthropic", description: "Claude / Claude API", icon: "claude", category: "ai", api: "https://status.claude.com/api/v2/status.json", url: "https://status.claude.com/" },
  { id: "cohere", name: "Cohere", description: "Cohere API / Embed", icon: "cohere", category: "ai", api: "https://status.cohere.com/api/v2/status.json", url: "https://status.cohere.com/" },
  // Cloud
  { id: "cloudflare", name: "Cloudflare", description: "CDN / DNS / Workers", icon: "cloudflare", category: "cloud", api: "https://www.cloudflarestatus.com/api/v2/status.json", url: "https://www.cloudflarestatus.com/" },
  { id: "digitalocean", name: "DigitalOcean", description: "Droplets / Spaces", icon: "digitalocean", category: "cloud", api: "https://status.digitalocean.com/api/v2/status.json", url: "https://status.digitalocean.com/" },
  { id: "linode", name: "Linode (Akamai)", description: "Compute / Object Storage", icon: "linode", category: "cloud", api: "https://status.linode.com/api/v2/status.json", url: "https://status.linode.com/" },
  { id: "render", name: "Render", description: "Web Services / Databases", icon: "render", category: "cloud", api: "https://status.render.com/api/v2/status.json", url: "https://status.render.com/" },
  { id: "flyio", name: "Fly.io", description: "Machines / Postgres", icon: "flyio", category: "cloud", api: "https://status.flyio.net/api/v2/status.json", url: "https://status.flyio.net/" },
  { id: "supabase", name: "Supabase", description: "Database / Auth / Storage", icon: "supabase", category: "cloud", api: "https://status.supabase.com/api/v2/status.json", url: "https://status.supabase.com/" },
  { id: "mongodb", name: "MongoDB Atlas", description: "Managed MongoDB Cloud", icon: "mongodb", category: "cloud", api: "https://status.mongodb.com/api/v2/status.json", url: "https://status.mongodb.com/" },
  { id: "bunny", name: "Bunny.net", description: "CDN / Edge Storage", icon: "bunny", category: "cloud", api: "https://status.bunny.net/api/v2/status.json", url: "https://status.bunny.net/" },
  // Developer
  { id: "github", name: "GitHub", description: "Repos / Actions / API", icon: "github", category: "dev", api: "https://www.githubstatus.com/api/v2/status.json", url: "https://www.githubstatus.com/" },
  { id: "vercel", name: "Vercel", description: "Deployments / Edge Network", icon: "vercel", category: "dev", api: "https://www.vercel-status.com/api/v2/status.json", url: "https://www.vercel-status.com/" },
  { id: "netlify", name: "Netlify", description: "Builds / Edge Functions", icon: "netlify", category: "dev", api: "https://www.netlifystatus.com/api/v2/status.json", url: "https://www.netlifystatus.com/" },
  { id: "npm", name: "npm", description: "Registry / Packages", icon: "npm", category: "dev", api: "https://status.npmjs.org/api/v2/status.json", url: "https://status.npmjs.org/" },
  { id: "pypi", name: "PyPI", description: "Python Package Index", icon: "pypi", category: "dev", api: "https://status.python.org/api/v2/status.json", url: "https://status.python.org/" },
  { id: "atlassian", name: "Atlassian", description: "Jira / Confluence", icon: "atlassian", category: "dev", api: "https://status.atlassian.com/api/v2/status.json", url: "https://status.atlassian.com/" },
  { id: "figma", name: "Figma", description: "Design / Dev Mode", icon: "figma", category: "dev", api: "https://status.figma.com/api/v2/status.json", url: "https://status.figma.com/" },
  { id: "twilio", name: "Twilio", description: "SMS / Voice / Email", icon: "twilio", category: "dev", api: "https://status.twilio.com/api/v2/status.json", url: "https://status.twilio.com/" },
  { id: "sentry", name: "Sentry", description: "Error Monitoring", icon: "sentry", category: "dev", api: "https://status.sentry.io/api/v2/status.json", url: "https://status.sentry.io/" },
  { id: "postman", name: "Postman", description: "API Platform", icon: "postman", category: "dev", api: "https://status.postman.com/api/v2/status.json", url: "https://status.postman.com/" },
  { id: "linear", name: "Linear", description: "Issue Tracking", icon: "linear", category: "dev", api: "https://linearstatus.com/api/v2/status.json", url: "https://linearstatus.com/" },
  // Community
  { id: "discord", name: "Discord", description: "Chat / Voice / API", icon: "discord", category: "community", api: "https://discordstatus.com/api/v2/status.json", url: "https://discordstatus.com/" },
  { id: "reddit", name: "Reddit", description: "Posts / Comments / API", icon: "reddit", category: "community", api: "https://www.redditstatus.com/api/v2/status.json", url: "https://www.redditstatus.com/" },
  { id: "twitch", name: "Twitch", description: "Live Streaming", icon: "twitch", category: "community", api: "https://status.twitch.com/api/v2/status.json", url: "https://status.twitch.com/" },
  { id: "zoom", name: "Zoom", description: "Meetings / Webinars", icon: "zoom", category: "community", api: "https://www.zoomstatus.com/api/v2/status.json", url: "https://www.zoomstatus.com/" },
];

const CACHE_TTL = 60000;
let cache = { t: 0, data: null };

async function fetchOne(s) {
  const base = {
    id: s.id,
    name: s.name,
    description: s.description,
    icon: s.icon,
    category: s.category,
    url: s.url,
  };
  try {
    const d = await fetchJson(s.api, {}, 4000);
    const raw = String(d?.status?.indicator || "").toLowerCase();
    const indicator = ["none", "minor", "major", "critical"].includes(raw) ? raw : "unknown";
    return {
      ...base,
      indicator,
      ok: indicator === "none",
      statusDescription: d?.status?.description || "",
      incidents: [],
      maintenances: [],
      updatedAt: d?.page?.updated_at || new Date().toISOString(),
    };
  } catch (e) {
    return {
      ...base,
      indicator: "unknown",
      ok: false,
      statusDescription: "",
      incidents: [],
      maintenances: [],
      updatedAt: "",
      error: String((e && e.message) || e),
    };
  }
}

async function attachIncidents(s, item) {
  const base = s.api.replace(/\/status\.json$/, "");
  const [incRes, maintRes] = await Promise.allSettled([
    fetchJson(base + "/incidents.json", {}, 2500),
    fetchJson(base + "/scheduled-maintenances.json", {}, 2500),
  ]);

  if (incRes.status === "fulfilled") {
    const d = incRes.value;
    item.incidents = (Array.isArray(d.incidents) ? d.incidents : []).slice(0, 3).map((inc) => ({
      name: inc.name || "Incident",
      status: inc.status || "",
      latestUpdate: String((inc.incident_updates && inc.incident_updates[0] && inc.incident_updates[0].body) || "").slice(0, 240),
    }));
  }
  if (maintRes.status === "fulfilled") {
    const d = maintRes.value;
    item.maintenances = (Array.isArray(d.scheduled_maintenances) ? d.scheduled_maintenances : []).slice(0, 3).map((m) => ({
      name: m.name || "Maintenance",
      status: m.status || "",
      latestUpdate: String((m.incident_updates && m.incident_updates[0] && m.incident_updates[0].body) || "").slice(0, 240),
    }));
  }
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const fresh = url.searchParams.get("fresh") === "1";
  if (!fresh && cache.data && Date.now() - cache.t < CACHE_TTL) {
    return json(cache.data);
  }

  const items = await Promise.all(SERVICES.map(fetchOne));
  const degraded = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !item.ok && item.indicator !== "unknown")
    .slice(0, 8);
  await Promise.all(
    degraded.map(async ({ item, idx }) => {
      await attachIncidents(SERVICES[idx], item);
    }),
  );

  const data = { ok: true, items, fetchedAt: new Date().toISOString() };
  cache = { t: Date.now(), data };
  return json(data);
}
