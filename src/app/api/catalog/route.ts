import { NextResponse } from "next/server";
import { scrapeContentCatalog } from "@/lib/scrape";
import type { CatalogResponse } from "@/lib/types";

// Headless-browser scrolling takes real time — give it room to run, and
// cache the result for a while so every visitor isn't triggering a fresh
// browser launch.
export const runtime = "nodejs";
export const maxDuration = 60;
export const revalidate = 1800; // 30 minutes

export async function GET() {
  try {
    const { items, method } = await scrapeContentCatalog();

    if (items.length === 0) {
      return NextResponse.json(
        {
          error:
            "Couldn't reach the Arc House content page, or its markup has changed. Try again in a moment.",
        },
        { status: 502 }
      );
    }

    const payload: CatalogResponse = {
      items: items.sort((a, b) => a.title.localeCompare(b.title)),
      fetchedAt: new Date().toISOString(),
      method,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown scrape error" },
      { status: 500 }
    );
  }
}
