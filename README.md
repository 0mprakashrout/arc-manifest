# Arc Manifest

Live outstanding-content tracker for [Arc House](https://community.arc.io) — paste your **My Contributions** page and see exactly which Reads/Videos you still owe, matched fresh against the current content catalog on every check (no static/cached list).

## How it works

- `/api/catalog` launches headless Chromium (`playwright-core` + `@sparticuz/chromium`, sized for serverless) and loads `community.arc.io/en/public/content`, then scrolls repeatedly until the infinite-scroll list stops growing before parsing the final HTML with `cheerio`. A plain `fetch()` only sees the first ~15 server-rendered items — the rest load client-side as you scroll — so a real browser is the only reliable way to see the full catalog (~150+ items).
- Results are cached for 30 minutes (`revalidate = 1800`) so the browser doesn't relaunch on every visitor — only whenever the cache expires.
- If the browser fails to launch for any reason, it falls back to the old plain-fetch approach (partial catalog, first batch only) rather than erroring out completely.
- Each catalog item also carries a thumbnail image pulled from its card on the listing page.
- The client compares your pasted contributions text against every catalog title. Since Arc House's contributions page is behind login, we couldn't see its exact format, so matching is a forgiving two-pass check: exact substring match first, then a significant-word-overlap fallback (handles truncated/reflowed titles). If something you've actually completed still shows "Outstanding," it likely means the title got mangled on paste — try pasting a wider chunk of the page around that item.

## Run locally

```bash
npm install
npm run dev
```

## Deploy to Vercel

The headless-browser scrape can take 15-30s on a cold run, so the API route is configured with `maxDuration = 60`. Hobby-tier Vercel projects support this out of the box with Fluid Compute (default for new projects) — if you hit a timeout, check Project Settings → Functions for the max duration allowed on your plan and either raise it or drop `maxDuration` in `src/app/api/catalog/route.ts` to match.

Same flow as your other Arc Testnet projects:

```bash
git init && git add -A && git commit -m "Arc Manifest"
git remote add origin https://github.com/0mprakashrout/arc-manifest.git
git push -u origin main
```

Then import the repo at vercel.com/new — no environment variables needed, the scrape happens server-side at request time.

## If the scraper needs tuning

If deployed results look off (missing items, wrong titles, wrong type), the extraction logic lives entirely in `src/lib/scrape.ts` — it's just a CSS-selector pass over the rendered HTML, so it's a quick fix once we can see real output from the live site.
