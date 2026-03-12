# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

RSS-to-JSON proxy running as a Cloudflare Worker. Drop-in replacement for rss2json.com. Clients request `GET /api?rss_url=<feed_url>` and receive parsed RSS/Atom feed data as JSON. Used by Soundstripe's HubSpot pages to render feed content.

## Development Commands

```bash
# Local development server
wrangler dev

# Deploy to Cloudflare
wrangler deploy

# Tail production logs
wrangler tail
```

There is no package.json, no build step, no test suite, and no linter. The project is a single JavaScript file deployed directly via Wrangler.

## Architecture

**Single-file worker** (`rss-proxy-worker.js`) with zero external dependencies. Configuration lives in `wrangler.toml`.

- **Request routing**: `/api` serves feed proxying, `/health` returns status, everything else 404s
- **CORS**: Origin allowlist configured via `ALLOWED_ORIGINS` env var in `wrangler.toml`; requests without a matching origin are rejected
- **Caching**: Two layers — Cloudflare Cache API (keyed by base64-encoded feed URL) and `cf.cacheTtl` on the outbound fetch. Both use a 5-minute TTL (`CACHE_SECONDS = 300`)
- **XML parsing**: Regex-based extraction (no DOM parser). Handles both RSS (`<item>`) and Atom (`<entry>`) feeds. Supports iTunes/podcast-specific tags
- **No npm/node_modules**: The worker runs entirely on Cloudflare's runtime with no bundling or dependencies
