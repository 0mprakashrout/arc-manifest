"use client";

import { useMemo, useState } from "react";
import type { CatalogResponse } from "@/lib/types";
import { matchContributions, type MatchResult } from "@/lib/match";

type KindFilter = "all" | "blog" | "video" | "external";

const KIND_LABEL: Record<string, string> = {
  blog: "Read",
  video: "Watch",
  external: "Read",
};

function formatRef(date: Date) {
  const y = date.getFullYear();
  const doy = Math.floor(
    (Number(date) - Number(new Date(y, 0, 0))) / 86400000
  );
  return `ARC-${y}-${String(doy).padStart(3, "0")}`;
}

export default function Home() {
  const [pastedText, setPastedText] = useState("");
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasReconciled, setHasReconciled] = useState(false);

  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [outstandingOnly, setOutstandingOnly] = useState(true);

  async function reconcile() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/catalog", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to load the content catalog.");
      }
      setCatalog(data as CatalogResponse);
      setHasReconciled(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  const results: MatchResult[] = useMemo(() => {
    if (!catalog) return [];
    return matchContributions(catalog.items, pastedText);
  }, [catalog, pastedText]);

  const stats = useMemo(() => {
    const total = results.length;
    const collected = results.filter((r) => r.matched).length;
    const outstanding = total - collected;
    const outstandingReads = results.filter(
      (r) => !r.matched && r.kind !== "video"
    ).length;
    const outstandingVideos = results.filter(
      (r) => !r.matched && r.kind === "video"
    ).length;
    return { total, collected, outstanding, outstandingReads, outstandingVideos };
  }, [results]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return results.filter((r) => {
      if (outstandingOnly && r.matched) return false;
      if (kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (q && !r.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [results, kindFilter, query, outstandingOnly]);

  const refNumber = useMemo(() => formatRef(new Date()), []);

  return (
    <main className="flex-1 flex flex-col items-center px-4 sm:px-6 py-10 sm:py-16">
      <div className="w-full max-w-3xl">
        {/* Header */}
        <header className="mb-10 sm:mb-14">
          <div
            className="flex items-baseline justify-between text-[11px] tracking-[0.18em] uppercase mb-4"
            style={{ color: "var(--ink-text-faint)", fontFamily: "var(--font-mono)" }}
          >
            <span>Arc House · Content Ledger</span>
            <span>{refNumber}</span>
          </div>
          <h1
            className="text-4xl sm:text-5xl leading-[1.05] mb-4"
            style={{ fontFamily: "var(--font-display)", fontWeight: 600 }}
          >
            Arc Manifest
          </h1>
          <p
            className="text-[15px] sm:text-base max-w-xl leading-relaxed"
            style={{ color: "var(--ink-text-dim)" }}
          >
            Paste your Arc House{" "}
            <span style={{ color: "var(--ink-text)" }}>My Contributions</span> page
            below. We reconcile it live against the current Arc House content
            catalog and show exactly what&apos;s still outstanding — nothing cached,
            fetched fresh each time.
          </p>
        </header>

        {/* Input panel */}
        <section
          className="rounded-lg border p-4 sm:p-5 mb-8"
          style={{ background: "var(--ink-surface)", borderColor: "var(--ink-hairline)" }}
        >
          <label
            className="block text-[11px] tracking-[0.14em] uppercase mb-2"
            style={{ color: "var(--ink-text-faint)", fontFamily: "var(--font-mono)" }}
          >
            My Contributions — pasted text
          </label>
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder={`Go to community.arc.io/en/public/contributors while signed in, select the full "My Contributions" page content (Ctrl/Cmd+A), copy, and paste it here.`}
            rows={7}
            className="w-full resize-y rounded-md border px-3 py-2.5 text-[13.5px] leading-relaxed outline-none transition-colors focus:border-[var(--stamp-amber)]"
            style={{
              background: "var(--ink-bg)",
              borderColor: "var(--ink-hairline)",
              color: "var(--ink-text)",
              fontFamily: "var(--font-mono)",
            }}
          />
          <div className="flex items-center justify-between mt-4 gap-3 flex-wrap">
            <p className="text-xs" style={{ color: "var(--ink-text-faint)" }}>
              {pastedText.trim().length === 0
                ? "Nothing pasted yet — matching still runs, everything will show as outstanding."
                : `${pastedText.trim().length.toLocaleString()} characters pasted.`}
            </p>
            <button
              onClick={reconcile}
              disabled={loading}
              className="rounded-md px-5 py-2 text-sm font-semibold tracking-wide transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{
                background: "var(--stamp-amber)",
                color: "#191308",
                fontFamily: "var(--font-sans)",
              }}
            >
              {loading
                ? "Fetching catalog…"
                : hasReconciled
                ? "Re-reconcile manifest"
                : "Reconcile manifest"}
            </button>
          </div>
          {error && (
            <p
              className="mt-3 text-[13px] rounded-md px-3 py-2 border"
              style={{
                color: "var(--stamp-red)",
                borderColor: "rgba(194,96,79,0.35)",
                background: "rgba(194,96,79,0.08)",
              }}
            >
              {error}
            </p>
          )}
        </section>

        {/* Stats */}
        {catalog && (
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
            <Stat label="Catalog items" value={stats.total} />
            <Stat label="Collected" value={stats.collected} accent="amber" />
            <Stat label="Outstanding" value={stats.outstanding} accent="teal" />
            <Stat
              label="Reads / Videos due"
              value={`${stats.outstandingReads} / ${stats.outstandingVideos}`}
              small
            />
          </section>
        )}

        {/* Controls */}
        {catalog && (
          <div className="flex flex-wrap items-center gap-2 mb-5">
            <div className="flex rounded-md border overflow-hidden" style={{ borderColor: "var(--ink-hairline)" }}>
              {(["all", "blog", "video", "external"] as KindFilter[]).map((k) => (
                <button
                  key={k}
                  onClick={() => setKindFilter(k)}
                  className="px-3 py-1.5 text-xs font-medium capitalize transition-colors"
                  style={{
                    background: kindFilter === k ? "var(--ink-surface-raised)" : "transparent",
                    color: kindFilter === k ? "var(--ink-text)" : "var(--ink-text-faint)",
                    fontFamily: "var(--font-mono)",
                    borderRight: "1px solid var(--ink-hairline)",
                  }}
                >
                  {k === "all" ? "All" : k === "blog" ? "Reads" : k === "video" ? "Videos" : "External"}
                </button>
              ))}
            </div>

            <label
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border cursor-pointer select-none"
              style={{ borderColor: "var(--ink-hairline)", color: "var(--ink-text-dim)" }}
            >
              <input
                type="checkbox"
                checked={outstandingOnly}
                onChange={(e) => setOutstandingOnly(e.target.checked)}
                className="accent-[var(--stamp-teal)]"
              />
              Outstanding only
            </label>

            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles…"
              className="ml-auto rounded-md border px-3 py-1.5 text-xs outline-none focus:border-[var(--stamp-amber)]"
              style={{ background: "var(--ink-surface)", borderColor: "var(--ink-hairline)", color: "var(--ink-text)", minWidth: 160 }}
            />
          </div>
        )}

        {/* Card grid */}
        {catalog && (
          <section>
            {visible.length === 0 ? (
              <div
                className="rounded-lg border border-dashed px-5 py-10 text-center text-sm"
                style={{ borderColor: "var(--ink-hairline)", color: "var(--ink-text-faint)" }}
              >
                {outstandingOnly
                  ? "Nothing outstanding for this filter — manifest clear."
                  : "No items match this filter."}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {visible.map((item) => (
                  <ContentCard key={item.slug} item={item} />
                ))}
              </div>
            )}
          </section>
        )}

        {catalog && (
          <p className="mt-8 text-[11px] text-center" style={{ color: "var(--ink-text-faint)", fontFamily: "var(--font-mono)" }}>
            Catalog fetched {new Date(catalog.fetchedAt).toLocaleString()} ·{" "}
            {catalog.method === "browser" ? "full scroll scrape" : "static fetch (partial)"} ·{" "}
            {catalog.items.length} items found. Formatting of &quot;My Contributions&quot; varies — if a completed item shows
            as outstanding, matching is by title overlap and may need a wider paste.
          </p>
        )}

        {!catalog && !loading && (
          <p className="text-center text-sm mt-4" style={{ color: "var(--ink-text-faint)" }}>
            Paste your contributions (optional) and click reconcile — the catalog loads live from Arc House.
          </p>
        )}
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  accent,
  small,
}: {
  label: string;
  value: string | number;
  accent?: "amber" | "teal";
  small?: boolean;
}) {
  const color =
    accent === "amber"
      ? "var(--stamp-amber-bright)"
      : accent === "teal"
      ? "var(--stamp-teal-bright)"
      : "var(--ink-text)";
  return (
    <div
      className="rounded-md border px-3.5 py-3"
      style={{ background: "var(--ink-surface)", borderColor: "var(--ink-hairline)" }}
    >
      <div
        className={small ? "text-lg" : "text-2xl"}
        style={{ fontFamily: "var(--font-display)", fontWeight: 600, color }}
      >
        {value}
      </div>
      <div
        className="text-[10px] tracking-[0.1em] uppercase mt-0.5"
        style={{ color: "var(--ink-text-faint)", fontFamily: "var(--font-mono)" }}
      >
        {label}
      </div>
    </div>
  );
}

function ContentCard({ item }: { item: MatchResult }) {
  const collected = item.matched;
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col rounded-lg border overflow-hidden transition-transform hover:-translate-y-0.5"
      style={{
        background: "var(--ink-surface)",
        borderColor: "var(--ink-hairline)",
        opacity: collected ? 0.5 : 1,
      }}
    >
      <div
        className="relative w-full aspect-[16/10] overflow-hidden"
        style={{ background: "var(--ink-surface-raised)" }}
      >
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.image}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover"
            style={{ filter: collected ? "grayscale(0.6)" : "none" }}
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center text-[11px] tracking-[0.1em] uppercase"
            style={{ color: "var(--ink-text-faint)", fontFamily: "var(--font-mono)" }}
          >
            {item.kind === "video" ? "Video" : "Arc House"}
          </div>
        )}

        <span
          className="absolute top-2 left-2 text-[9px] tracking-[0.1em] uppercase px-2 py-1 rounded"
          style={{
            fontFamily: "var(--font-mono)",
            color: item.kind === "video" ? "#0c0e13" : "#0c0e13",
            background: item.kind === "video" ? "var(--stamp-teal-bright)" : "var(--stamp-amber-bright)",
            fontWeight: 600,
          }}
        >
          {KIND_LABEL[item.kind]}
        </span>

        {collected && (
          <span
            className="stamp-anim absolute top-2 right-2 text-[10px] tracking-[0.1em] uppercase font-semibold px-2 py-1 rounded border"
            style={{
              color: "var(--stamp-amber-bright)",
              borderColor: "var(--stamp-amber)",
              background: "rgba(12,14,19,0.85)",
              fontFamily: "var(--font-mono)",
              transform: "rotate(-6deg)",
            }}
          >
            ✓ Collected
          </span>
        )}
      </div>

      <div className="flex-1 flex flex-col gap-2 px-3 py-3">
        <p
          className="text-[13.5px] leading-snug line-clamp-3"
          style={{
            color: collected ? "var(--ink-text-dim)" : "var(--ink-text)",
            textDecoration: collected ? "line-through" : "none",
            textDecorationColor: "var(--ink-text-faint)",
          }}
        >
          {item.title}
        </p>
        {!collected && (
          <span
            className="mt-auto self-start text-[9px] tracking-[0.12em] uppercase font-semibold px-2 py-1 rounded"
            style={{
              color: "#0c0e13",
              background: "var(--stamp-teal)",
              fontFamily: "var(--font-mono)",
            }}
          >
            Outstanding
          </span>
        )}
      </div>
    </a>
  );
}
