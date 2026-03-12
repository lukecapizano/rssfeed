# RSS Proxy Worker

The RSS Proxy Worker is designed to parse an RSS feed into JSON for use on the marketing site, specifically to display podcasts and their associated data. 

It is configured to work on 

## Setup

This repo is connected to a Cloudflare Worker 

## Use 

Attach a param of rss_url=[YOUR_RSS_FEED] to the Cloudflare worker domain: [final domain here]


## Deployment

Any changes pushed to the main branch will be deployed automatically. 

## Code

### rss-proxy-worker.js 

This is what parses the RSS feed into JSON. 

### wrangler.toml

These are the settings for the [Cloudflare Worker](https://workers.cloudflare.com/). Anything added here will get published in the settings of the worker. 

Cloudflare documents all possible values in this file: [Cloudflare Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/#inheritable-keys) 

Below the settings are the [environment variables](https://developers.cloudflare.com/workers/configuration/environment-variables/#environment-variables-and-nodejs-compatibility)

`ALLOWED_ORIGINS` are domains that are allowed to perform fetches: 
* https://app.hubspot.com: development area of hubspot
* https://www.soundstripe.com: marketing website 
* https://4192879.hubspotpreview-na1.com: preview domain for hubspot pages

## Resources

[Cloudflare Worker Docs](https://developers.cloudflare.com/workers/)

name