# RSS-to-JSON Proxy

A Cloudflare Worker that fetches RSS or Atom feeds and returns them as JSON. Drop-in replacement for rss2json.com with no external dependencies.

## How It Works

A browser-side client sends a request like:

```
GET https://<worker-name>.workers.dev/api?rss_url=https://example.com/feed.xml
```

The worker fetches the feed, parses the XML with regex, and returns structured JSON. Responses are cached for 5 minutes.

### Endpoints

| Route     | Description                          |
|-----------|--------------------------------------|
| `/api`    | Proxy an RSS/Atom feed to JSON       |
| `/health` | Returns `{ "status": "ok", "ts": … }` |

### Query Parameters

| Parameter | Required | Description                                         |
|-----------|----------|-----------------------------------------------------|
| `rss_url` | Yes      | The feed URL to fetch (also accepts `url`)          |
| `count`   | No       | Max items to return (default 20, hard max 100)      |

### Supported Feed Formats

- RSS 2.0 (`<item>` elements)
- Atom (`<entry>` elements)
- iTunes/podcast extensions (episode, season, duration, etc.)

## Prerequisites

- A [Cloudflare](https://dash.cloudflare.com) account
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/) installed: `npm install -g wrangler`
- Authenticated with Cloudflare: `wrangler login`

## Configuration

Environment variables are set in `wrangler.toml` under `[vars]`:

| Variable          | Description                                              |
|-------------------|----------------------------------------------------------|
| `ALLOWED_ORIGINS` | Comma-separated list of origins allowed to call the API  |
| `MAX_ITEMS`       | Default max items per response (default: 20)             |

If `ALLOWED_ORIGINS` is empty, CORS is open to all origins. When set, requests without a matching `Origin` header receive a 403.

## Local Development

Start a local dev server:

```bash
wrangler dev
```

This runs the worker at `http://localhost:8787`. Since the worker enforces origin checks, test with curl by passing an `Origin` header:

```bash
curl -H "Origin: https://www.soundstripe.com" \
  "http://localhost:8787/api?rss_url=https://feeds.bbci.co.uk/news/rss.xml"
```

Or hit the health check (no origin required):

```bash
curl http://localhost:8787/health
```

## Deploy

```bash
wrangler deploy
```

This publishes the worker to Cloudflare's edge network using the settings in `wrangler.toml`.

### Viewing Production Logs

```bash
wrangler tail
```

## Response Format

```json
{
  "status": "ok",
  "feed": {
    "url": "https://example.com/feed.xml",
    "title": "Example Feed",
    "link": "https://example.com",
    "author": "",
    "description": "An example RSS feed",
    "image": "https://example.com/logo.png"
  },
  "items": [
    {
      "title": "Article Title",
      "pubDate": "Mon, 01 Jan 2024 00:00:00 GMT",
      "link": "https://example.com/article",
      "guid": "https://example.com/article",
      "author": "Author Name",
      "thumbnail": "",
      "description": "Short summary…",
      "content": "Full HTML content…",
      "enclosure": null,
      "categories": ["Tech", "News"],
      "episode": "",
      "episodeType": "",
      "season": "",
      "duration": "",
      "explicit": "",
      "itunesTitle": "",
      "itunesImage": ""
    }
  ]
}
```
