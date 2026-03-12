/**
 * RSS-to-JSON Proxy — Cloudflare Worker
 * Drop-in replacement for rss2json.com
 *
 * SETUP STEPS:
 * 1. Go to dash.cloudflare.com → Workers & Pages → Create Worker
 * 2. Paste this entire file
 * 3. Set environment variables (see below)
 * 4. Deploy
 *
 * USAGE:
 *   GET https://your-worker.workers.dev/api?rss_url=https://...
 *
 * ENVIRONMENT VARIABLES (Workers → Settings → Variables):
 *   ALLOWED_ORIGINS   Comma-separated origins: "https://mysite.com,https://yourportal.hs-sites.com"
 *   MAX_ITEMS         Max feed items to return, default 20
 *   ALLOWED_FEED_DOMAINS  Comma-separated domains: "feeds.riverside.fm,anchor.fm"
 */

const CACHE_SECONDS = 300;
const HARD_MAX_ITEMS = 100;
const DEFAULT_MAX_ITEMS = 20;
const MAX_FEED_BYTES = 5 * 1024 * 1024; // 5 MB

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({ status: "ok", ts: Date.now() });
    }

    if (url.pathname !== "/api") {
      return json({ error: "Not found" }, 404);
    }

    // ── CORS / Origin check ──────────────────────────────────────────────────
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = parseList(env.ALLOWED_ORIGINS);
    const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405, corsHeaders);
    }

    if (!origin || (allowedOrigins.length > 0 && !allowedOrigins.includes(origin))) {
      return json({ error: "Origin not allowed" }, 403, corsHeaders);
    }

    // ── PARAMS ───────────────────────────────────────────────────────────────
    const rssUrl = url.searchParams.get("rss_url") || url.searchParams.get("url");
    if (!rssUrl) {
      return json({ error: "Missing rss_url parameter" }, 400, corsHeaders);
    }

    try {
      const parsed = new URL(rssUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    } catch {
      return json({ error: "Invalid rss_url" }, 400, corsHeaders);
    }

    const allowedDomains = parseList(env.ALLOWED_FEED_DOMAINS);
    if (allowedDomains.length > 0) {
      const feedHost = new URL(rssUrl).hostname;
      if (!allowedDomains.some((domain) => feedHost === domain || feedHost.endsWith("." + domain))) {
        return json({ error: "Feed domain not allowed" }, 403, corsHeaders);
      }
    }

    const maxItems = Math.min(
      parseInt(url.searchParams.get("count") || env.MAX_ITEMS || DEFAULT_MAX_ITEMS, 10),
      HARD_MAX_ITEMS
    );

    // ── FETCH & PARSE ─────────────────────────────────────────────────────────
    try {
      const cacheKey = new Request(`https://rss-cache.internal/${btoa(rssUrl)}`);
      const cache = caches.default;

      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) {
        const body = await cachedResponse.json();
        return json(body, 200, corsHeaders);
      }

      const feedResponse = await fetch(rssUrl, {
        headers: { "User-Agent": "RSS-Proxy/1.0 (Cloudflare Worker)" },
        cf: { cacheTtl: CACHE_SECONDS },
      });

      if (!feedResponse.ok) {
        return json({ error: `Feed returned HTTP ${feedResponse.status}` }, 502, corsHeaders);
      }

      const contentLength = feedResponse.headers.get("content-length");
      if (contentLength && parseInt(contentLength, 10) > MAX_FEED_BYTES) {
        return json({ error: "Feed too large" }, 413, corsHeaders);
      }

      const xml = await feedResponse.text();
      const result = parseRSS(xml, rssUrl, maxItems);

      await cache.put(
        cacheKey,
        new Response(JSON.stringify(result), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": `public, max-age=${CACHE_SECONDS}`,
          },
        })
      );

      return json(result, 200, corsHeaders);
    } catch (err) {
      console.error("Feed fetch/parse error:", err.message);
      return json({ error: "Failed to fetch or parse feed" }, 502, corsHeaders);
    }
  },
};

// ─── RSS/ATOM PARSER ──────────────────────────────────────────────────────────

function parseRSS(xml, feedUrl, maxItems) {
  const isAtom = xml.includes("<feed") && xml.includes('xmlns="http://www.w3.org/2005/Atom"');
  const itemTag = isAtom ? "entry" : "item";

  return {
    status: "ok",
    feed: {
      url: feedUrl,
      title: extractTag(xml, "title"),
      link: isAtom ? extractAtomLink(xml) : extractTag(xml, "link"),
      author: extractTag(xml, "author") || extractTag(xml, "managingEditor"),
      description: extractTag(xml, "description") || extractTag(xml, "subtitle"),
      image: extractFeedImage(xml),
    },
    items: extractAll(xml, itemTag)
      .slice(0, maxItems)
      .map((item) => ({
        title: extractTag(item, "title"),
        pubDate: extractTag(item, isAtom ? "published" : "pubDate") || extractTag(item, "updated"),
        link: isAtom ? extractAtomLink(item) : extractTag(item, "link"),
        guid: extractTag(item, isAtom ? "id" : "guid"),
        author: extractTag(item, "author") || extractTag(item, "dc:creator"),
        thumbnail: extractThumbnail(item),
        description: stripCdata(extractTag(item, "description") || extractTag(item, "summary")),
        content: stripCdata(
          extractTag(item, "content:encoded") ||
          extractTag(item, "content") ||
          extractTag(item, "description") ||
          extractTag(item, "summary")
        ),
        enclosure: extractEnclosure(item),
        categories: extractAll(item, "category").map((c) => extractTag(c, "category")),
        episode: extractTag(item, "itunes:episode"),
        episodeType: extractTag(item, "itunes:episodeType"),
        season: extractTag(item, "itunes:season"),
        duration: extractTag(item, "itunes:duration"),
        explicit: extractTag(item, "itunes:explicit"),
        itunesTitle: extractTag(item, "itunes:title"),
        itunesImage: extractItunesImage(item),
      })),
  };
}

// ─── XML HELPERS ─────────────────────────────────────────────────────────────

function extractTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? stripCdata(m[1].trim()) : "";
}

function extractAll(xml, tag) {
  return xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?<\\/${tag}>`, "gi")) || [];
}

function extractAtomLink(xml) {
  const m = xml.match(/<link[^>]+href=["']([^"']+)["']/i);
  return m ? m[1] : extractTag(xml, "link");
}

function extractFeedImage(xml) {
  const imgBlock = xml.match(/<image>([\s\S]*?)<\/image>/i);
  if (imgBlock) return extractTag(imgBlock[1], "url");
  const itunes = xml.match(/<itunes:image[^>]+href=["']([^"']+)["']/i);
  return itunes ? itunes[1] : "";
}

function extractThumbnail(item) {
  const m =
    item.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ||
    item.match(/<media:content[^>]+url=["']([^"']+)["']/i);
  return m ? m[1] : "";
}

function extractItunesImage(item) {
  const m = item.match(/<itunes:image[^>]+href=["']([^"']+)["']/i);
  return m ? m[1] : "";
}

function extractEnclosure(item) {
  const m = item.match(/<enclosure([^>]+)\/?>/i);
  if (!m) return null;
  const a = m[1];
  return {
    url: (a.match(/url=["']([^"']+)["']/i) || [])[1] || "",
    type: (a.match(/type=["']([^"']+)["']/i) || [])[1] || "",
    length: parseInt((a.match(/length=["']([^"']+)["']/i) || [])[1] || "0", 10),
  };
}

function stripCdata(str) {
  return (str || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

// ─── UTILS ────────────────────────────────────────────────────────────────────

function parseList(str) {
  return (str || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function buildCorsHeaders(origin, allowedOrigins) {
  const allowed =
    allowedOrigins.length === 0
      ? "*"
      : allowedOrigins.includes(origin)
      ? origin
      : allowedOrigins[0];

  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}