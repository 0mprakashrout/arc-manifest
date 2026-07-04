import * as cheerio from "cheerio";
import type { ContentItem, ContentKind } from "./types";

const BASE = "https://community.arc.io";
const CONTENT_PATH = "/en/public/content";

// Arc House content lives under these three path prefixes.
const KIND_BY_SEGMENT: Record<string, ContentKind> = {
  blogs: "blog",
  videos: "video",
  externals: "external",
};

const ITEM_HREF_RE = /\/public\/(blogs|videos|externals)\/([a-z0-9-]+)/i;

function normalizeUrl(href: string): string {
  if (href.startsWith("http")) return href.split("?")[0];
  return `${BASE}${href.startsWith("/") ? "" : "/"}${href}`.split("?")[0];
}

function absolutizeImage(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("http")) return src;
  if (src.startsWith("//")) return `https:${src}`;
  if (src.startsWith("/")) return `${BASE}${src}`;
  return src;
}

function extractImageFromEl(
  $: cheerio.CheerioAPI,
  el: Parameters<cheerio.CheerioAPI>[0]
): string | undefined {
  const $el = $(el);
  const img = $el.find("img").first();
  if (img.length) {
    const src =
      img.attr("src") ||
      img.attr("data-src") ||
      img.attr("srcset")?.split(",")[0]?.trim().split(" ")[0];
    const abs = absolutizeImage(src);
    if (abs) return abs;
  }
  // Some cards use a CSS background-image on a div instead of an <img>.
  const bgEl = $el.find("[style*='background-image']").first();
  const style = bgEl.attr("style");
  if (style) {
    const match = style.match(/background-image:\s*url\((['"]?)(.*?)\1\)/i);
    if (match?.[2]) return absolutizeImage(match[2]);
  }
  return undefined;
}

function extractItemsFromHtml(html: string): ContentItem[] {
  const $ = cheerio.load(html);
  const bySlug = new Map<string, ContentItem>();

  $("a[href*='/public/blogs/'], a[href*='/public/videos/'], a[href*='/public/externals/']").each(
    (_, el) => {
      const hrefRaw = $(el).attr("href");
      if (!hrefRaw) return;
      const match = hrefRaw.match(ITEM_HREF_RE);
      if (!match) return;

      const [, segment, slug] = match;
      const kind = KIND_BY_SEGMENT[segment.toLowerCase()];
      if (!kind) return;

      // Prefer a heading inside the link (list/featured cards use h2/h3),
      // fall back to the anchor's own text.
      const heading = $(el).find("h1,h2,h3,h4").first().text().trim();
      const text = heading || $(el).text().trim();

      if (!text || text.length < 3) return;
      // Skip anchors that are just images/duration badges with no title.
      if (/^\d+:\d+$/.test(text)) return;

      const url = normalizeUrl(hrefRaw);
      const image = extractImageFromEl($, el);
      const existing = bySlug.get(slug);
      // Keep the longest / most descriptive title we've seen for this slug,
      // and hang onto an image the moment any occurrence of this card has one.
      if (!existing || text.length > existing.title.length || (!existing.image && image)) {
        bySlug.set(slug, {
          slug,
          url,
          title: text.length >= (existing?.title.length ?? 0) ? text : existing!.title,
          kind,
          tags: existing?.tags ?? [],
          image: image ?? existing?.image,
        });
      }
    }
  );

  return Array.from(bySlug.values());
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      // Always hit the network fresh — this route has its own cache header.
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/**
 * Fallback: plain server-side fetch of the content listing (+ a few page
 * query variants). Only ever sees whatever batch is server-rendered on
 * first load — Arc House loads the rest via infinite scroll — so this
 * is a last resort if the headless browser can't launch.
 */
async function scrapeContentCatalogViaFetch(maxPages = 6): Promise<{
  items: ContentItem[];
  pagesFetched: number;
}> {
  const all = new Map<string, ContentItem>();
  let pagesFetched = 0;

  const candidateUrls: string[] = [`${BASE}${CONTENT_PATH}`];
  for (let p = 2; p <= maxPages; p++) {
    candidateUrls.push(`${BASE}${CONTENT_PATH}?page=${p}`);
  }

  for (const url of candidateUrls) {
    const html = await fetchPage(url);
    if (!html) continue;
    pagesFetched++;

    const found = extractItemsFromHtml(html);
    let newCount = 0;
    for (const item of found) {
      if (!all.has(item.slug)) newCount++;
      all.set(item.slug, item);
    }

    // First page always "succeeds"; stop paginating once a page adds nothing new.
    if (url !== candidateUrls[0] && newCount === 0) break;
  }

  return { items: Array.from(all.values()), pagesFetched };
}

/**
 * Primary path: launches headless Chromium, loads the content page, and
 * scrolls repeatedly to trigger Arc House's infinite-scroll loading until
 * the item count stops growing (or we hit the scroll cap). This is the
 * only reliable way to see the full catalog — a plain fetch only returns
 * the first server-rendered batch (~15 items).
 */
async function scrapeContentCatalogViaBrowser(): Promise<{
  items: ContentItem[];
} | null> {
  let browser: import("playwright-core").Browser | null = null;
  try {
    const { chromium: playwrightChromium } = await import("playwright-core");
    const chromium = (await import("@sparticuz/chromium")).default;

    browser = await playwrightChromium.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });

    const page = await browser.newPage({ viewport: { width: 1280, height: 2200 } });
    await page.goto(`${BASE}${CONTENT_PATH}`, {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });

    const ITEM_SELECTOR =
      "a[href*='/public/blogs/'], a[href*='/public/videos/'], a[href*='/public/externals/']";

    let stableRounds = 0;
    let previousCount = 0;
    const maxScrolls = 60;

    for (let i = 0; i < maxScrolls; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(500);

      const currentCount = await page.locator(ITEM_SELECTOR).count();
      if (currentCount === previousCount) {
        stableRounds++;
        // A few consecutive non-growing scrolls means we've hit the bottom.
        if (stableRounds >= 4) break;
      } else {
        stableRounds = 0;
      }
      previousCount = currentCount;
    }

    const html = await page.content();
    await browser.close();
    browser = null;

    return { items: extractItemsFromHtml(html) };
  } catch {
    if (browser) {
      await browser.close().catch(() => {});
    }
    return null;
  }
}

/**
 * Scrapes the live Arc House "Content" listing, preferring the headless
 * browser (sees the full infinite-scroll catalog) and falling back to a
 * plain fetch (partial catalog) only if the browser can't launch in this
 * environment.
 */
export async function scrapeContentCatalog(): Promise<{
  items: ContentItem[];
  method: "browser" | "fetch";
}> {
  const viaBrowser = await scrapeContentCatalogViaBrowser();
  if (viaBrowser && viaBrowser.items.length > 0) {
    return { items: viaBrowser.items, method: "browser" };
  }

  const viaFetch = await scrapeContentCatalogViaFetch();
  return { items: viaFetch.items, method: "fetch" };
}
