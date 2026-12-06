# Clockstep

Paste any coding problem, get a verified 8-bit animated video of the solution.

Clockstep is a static website. You paste a problem, pick one or more approaches, and choose any model from OpenAI, Anthropic, Gemini, or OpenRouter. The model writes a JavaScript solution against a small visualization API. A sandboxed worker runs that code against the model's own tests. When the tests pass, the same event trace drives the on-screen player, the chiptune, and a 1080×1920 reel export. When they fail, you see the error instead of a made-up animation.

Saved demos run with no API key: binary search, two prices solved by brute force and by a hash map, breadth-first search on a maze, and a one-row dynamic-programming hop count.

![Clockstep home, with the problem composer and a live hash-map preview](docs/media/home.png)

The workspace puts the problem and the model beside the player. Brute force and the hash map for the same prices problem run side by side, with step counts.

![Pair of prices, brute force beside the hash map](docs/media/workspace.png)

A frame from the checked-in sample export, 1080×1920:

![Binary search reel frame: the midpoint 31 is too large](docs/media/reel-frame.png)

The sample file is [docs/media/sample-reel.webm](docs/media/sample-reel.webm) (about five seconds, with sound). This environment's Chrome can encode H.264 but not AAC, so the exporter used the WebM fallback. In Chrome or Edge with an AAC encoder the same button writes an MP4.

## How a reel is made

```mermaid
flowchart LR
  problem[Problem text] --> identity[Canonical id and similarity]
  identity --> cache{IndexedDB cache}
  cache -->|hit| trace[Verified trace]
  cache -->|miss| model[Model adapter]
  model --> sandbox[Sandbox worker]
  sandbox -->|tests fail| retry[One retry with the error]
  retry --> sandbox
  sandbox -->|tests pass| trace
  trace --> player[Canvas player]
  trace --> sound[Chiptune]
  trace --> export[1080x1920 export]
```

The trace is the contract. A solution does not draw pixels. It calls `viz.caption`, `viz.array`, `viz.compare`, `viz.hash`, `viz.paint`, `viz.table`, and the other helpers in `src/sandbox/api.ts`. Each caption commits a frame. The reducer in `src/core/reduce.ts` is the only thing that turns events into a board. The player, the sound engine, and the exporter all read those frames, so a reel cannot drift from what you stepped through.

The board can show several structures at once:

- arrays, pointers, and range marks
- hash maps and sets
- stacks and queues
- grids
- graphs and trees
- DP tables
- a variables strip
- the caption for the step

Sound is synthesized in the browser. Pitch follows values on a pentatonic scale, so a compare and a swap are short square-wave blips rather than samples.

## Approaches and models

The home page is the product. Pick **Let AI pick**, **Show several**, or up to three approaches. For a pasted problem, a short model call proposes 2–4 approaches that fit that problem (recursion and breadth-first search for a tree, not a fixed pair like brute force and two pointers). If that call fails, the page falls back to a generic list. Comparison is side by side in the workspace and back to back in the exported reel, with step counts on the end card.

**Free (hosted)** is the default. It needs a signed-in account: 10 free generations, then Pro at $9.99 a month. Advanced providers (OpenRouter, OpenAI, Anthropic, Gemini) use a key saved in this browser and do not need an account. Choosing one of those without a key opens Settings instead of calling the model. The model field is free text for those providers. Hosted mode only accepts `deepseek/deepseek-v4-flash` (the default) and `openai/gpt-5-mini`. You can send the same problem to a second model and compare the verified traces.

A local scorecard records, per provider and model id, whether the tests passed, whether the first try was enough, how many retries ran, latency, and step count. It lives in `localStorage`. Demos do not count, because no model was called.

API keys are entered on the settings page and stored only in this browser. They are not written into the repo.

## Cache

Before a model is called, Clockstep looks for a verified generation.

- A LeetCode number or `/problems/slug` becomes an id such as `lc:1` or `lc:two-sum`. The number and the slug are aliases of each other.
- Anything else is `text:` plus a hash of the normalized wording.
- If the wording is not an exact hit, token Jaccard similarity looks for a near-duplicate. Above the threshold, the site asks before reusing it.
- A hit can have several versions (different models or approaches). The default is the best-scoring passing trace, which prefers fewer steps.
- The cache stores the solution source, tests, trace JSON, hook title, and the model that produced it. It does not store the rendered video, so the end card can change. The last exported file can be kept beside the trace for a quick download.
- **Regenerate (choose model)** skips the cache and stores another version.

`GenerationCache` in `src/cache/types.ts` is the storage seam. `IndexedDbCache` is what the site uses. `MemoryCache` is the test double. The browser still checks IndexedDB first.

On the hosted site, a miss then checks the shared store: `GET /api/generations?problemId=lc:two-sum&approachId=hash-map`. After the sandbox verifies a run, the page `POST`s that same JSON (never the video) and later visitors skip the model. Similarity stays on the client. `RemoteSharedCache` remains the note for a separate host using the older `/v1/generations` shape.

The five reference programs in `src/demos/catalog.ts` are checked in. On startup they run through the same sandbox that model output uses, and the passing traces seed IndexedDB. `npm test` checks those traces against separate oracles.

## Add a visualization event

1. Add a variant to `VizEvent` in `src/core/types.ts`.
2. Add a method on the recorder in `src/sandbox/api.ts`.
3. Teach `reduceEvents` how the event changes the board, and give it a cue in `cueFor` if it should make a sound.
4. Draw the new board field from `drawBoard`.
5. Mention the method in `VIZ_GUIDE` inside `src/llm/prompt.ts`, or models will not call it.

A new reference demo is a `DemoSpec` in `src/demos/catalog.ts` plus an oracle assertion in `src/demos/catalog.test.ts`.

## Add a model provider

Implement the `LlmProvider` interface in `src/llm/providers.ts` and append it to `providers`. `complete()` receives the key, the free-text model id, and an optional base URL. Do not bake the model id in as the only choice. Put one or two suggestions on the object for convenience.

Browser notes:

- Gemini's REST API accepts a browser key.
- Anthropic calls send `anthropic-dangerous-direct-browser-access`.
- OpenAI's API host blocks browser CORS. Set a base URL to a proxy you control, or call that model through OpenRouter.
- OpenRouter uses one key and `vendor/model` ids.

## Scripts

```bash
npm install
npm test
npm run dev
npm run build
npm run preview
```

`npm test` runs Vitest. It covers the reducer, the sandbox (including the step cap), demo oracles, cache identity and fuzzy match, a mocked model that fails once and then passes, and the scorecard.

## Hosted mode

Free (hosted) calls OpenRouter with `OPENROUTER_API_KEY` from `/api/generate`. The key never reaches the browser. Models are `deepseek/deepseek-v4-flash` (default) and `openai/gpt-5-mini`, capped at 4096 tokens.

A signed-in account is required. Anonymous visitors can still browse, play demos, and use a bring-your-own-key under Advanced with no account and no cap.

- Free: 10 generations for the life of the account (`FREE_LIFETIME_LIMIT`, default 10).
- Pro: $9.99/month, 100 generations each ISO week, resetting Monday 00:00 UTC (`PRO_WEEKLY_LIMIT`, default 100).
- A verified trace already in the shared cache does not count.
- Repair and retry calls for the same generation share one use. Raw model calls still have a per-user daily safety cap (`USER_DAILY_LLM_CAP`, default 360) and the global cap `GLOBAL_DAILY_LIMIT` (default 300).

Counters, subscription status, and the shared trace cache live in Upstash Redis. On Vercel, hosted generation fails closed if those env vars are missing. `npm run dev` falls back to an in-memory store.

### Accounts and billing

1. Create a Clerk application. Enable **Email** and **Google**. Add `http://localhost:5173` and `https://clockstep.vercel.app` as allowed origins. The publishable key is `VITE_CLERK_PUBLISHABLE_KEY` or the Marketplace name `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. The secret is `CLERK_SECRET_KEY`.
2. Create a Stripe account (test mode is enough to start). `npm run stripe:setup` with `STRIPE_SECRET_KEY` set creates the Clockstep Pro product and the $9.99/month price (lookup key `clockstep_pro_monthly`) and prints the price id. Set `STRIPE_PRICE_ID` to that id.
3. In Stripe, add a webhook endpoint `https://clockstep.vercel.app/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`. Set `STRIPE_WEBHOOK_SECRET` to the signing secret. For local tests, the Stripe CLI can forward to `http://localhost:5173/api/stripe/webhook`.
4. Set `APP_URL` to the site origin, such as `https://clockstep.vercel.app`.
5. Set Redis to `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or the Marketplace names `KV_REST_API_URL` and `KV_REST_API_TOKEN`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | for hosted calls | Server-side OpenRouter key |
| `UPSTASH_REDIS_REST_URL` or `KV_REST_API_URL` | yes on Vercel | Usage, subscriptions, shared traces |
| `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_TOKEN` | yes on Vercel | Upstash REST token |
| `VITE_CLERK_PUBLISHABLE_KEY` or `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | for sign-in | Clerk publishable key, public in the browser |
| `CLERK_SECRET_KEY` | for sign-in | Verifies the session JWT |
| `STRIPE_SECRET_KEY` | for Pro | Stripe secret key. Without it, upgrade says “Pro coming soon” |
| `STRIPE_WEBHOOK_SECRET` | for Pro | Webhook signing secret |
| `STRIPE_PRICE_ID` | for Pro | Monthly price from `npm run stripe:setup` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` or `VITE_STRIPE_PUBLISHABLE_KEY` | no | Optional. Checkout redirects and does not use it |
| `APP_URL` | for Pro | Checkout return origin. Production defaults to `https://clockstep.vercel.app` |
| `FREE_LIFETIME_LIMIT` | no | Free generations, default 10 |
| `PRO_WEEKLY_LIMIT` | no | Pro generations per week, default 100 |
| `USER_DAILY_LLM_CAP` | no | Raw model calls per user per day, default 360 |
| `GLOBAL_DAILY_LIMIT` | no | Raw model calls for the whole site per day, default 300 |

Pro renews monthly until it is canceled in the billing portal. The current period is not refunded, except where the law requires it.

## Deploy

`npm run build` writes a static `dist/` directory.

Vercel project settings:

- Framework: **Vite**
- Build command: `npm run build`
- Output directory: `dist`

`vercel.json` sets those and rewrites every path except `/api/*` to `index.html`, so the serverless routes and the client routes (`/library`, `/workspace`, `/settings`, `/scorecard`, `/pricing`, `/account`) both work. Netlify and Cloudflare Pages still use `public/_redirects` for the static shell; hosted generation itself runs on Vercel, where the `/api` functions exist.

Bring-your-own-key mode still keeps keys, the scorecard, and the IndexedDB library in the visitor's browser.

## Export

The reel is 1080×1920. A title card, the animation, captions, and an end card (with step counts when you compare approaches) are drawn on a canvas. Audio is the same chiptune schedule as playback, rendered to PCM so it stays aligned.

- **Chrome and Edge:** WebCodecs H.264 + AAC, muxed to MP4 with `mp4-muxer`. That is the file Instagram, YouTube Shorts, and TikTok accept.
- **Safari:** WebCodecs is often available. If AAC or H.264 is missing, the site records in real time instead.
- **Firefox:** WebCodecs video may exist without an AAC encoder. The fallback is `canvas.captureStream` plus `MediaRecorder`, usually WebM, recorded at playback speed.

`mp4-muxer` is the library this project uses. Its author now points people at Mediabunny; the calls here stay on the muxer API the reel exporter was written against.

## Layout

Desktop is the primary layout: a landing composer, a workspace with the problem and model controls beside the player, a library, settings, and the scorecard. The same pages reflow under about 980px wide so a phone browser can still press play.

## Project map

```
src/sandbox/     viz API, runner, worker
src/core/        events, reducer, problem ids
src/llm/         prompts, providers, generate-and-retry
src/cache/       IndexedDB, memory, shared HTTP client
src/demos/       reference solutions that seed the library
src/render/      pixel board and reel frame
src/export/      timeline and MP4 or WebM
src/pages/       home, workspace, library, settings, scorecard
api/             Vercel Node routes: generate, approaches, generations, quota, billing, Stripe webhook
server/          plan limits, Clerk auth, Stripe, Redis or memory store, OpenRouter proxy
```
