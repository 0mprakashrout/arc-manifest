import type { ContentItem } from "./types";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’"“”]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with",
  "is", "are", "your", "you", "how", "what", "vs", "at", "by", "from",
]);

function significantWords(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export interface MatchResult extends ContentItem {
  matched: boolean;
  matchConfidence: "exact" | "fuzzy" | "none";
}

/**
 * Determines which catalog items already appear in the pasted contributions
 * text. Contribution page formatting isn't something we can see (it sits
 * behind login), so matching is deliberately forgiving: an exact substring
 * hit is "exact", and a high overlap of the title's significant words
 * counts as "fuzzy" (handles truncated / reflowed titles).
 */
export function matchContributions(
  items: ContentItem[],
  pastedText: string
): MatchResult[] {
  const haystack = normalize(pastedText);

  return items.map((item) => {
    const normalizedTitle = normalize(item.title);

    if (normalizedTitle.length > 0 && haystack.includes(normalizedTitle)) {
      return { ...item, matched: true, matchConfidence: "exact" };
    }

    const words = significantWords(item.title);
    if (words.length === 0) {
      return { ...item, matched: false, matchConfidence: "none" };
    }

    const hits = words.filter((w) => haystack.includes(w)).length;
    const ratio = hits / words.length;

    // Require near-complete overlap so short/generic titles don't
    // false-positive against unrelated contribution text.
    const threshold = words.length <= 3 ? 1 : 0.8;

    if (ratio >= threshold) {
      return { ...item, matched: true, matchConfidence: "fuzzy" };
    }

    return { ...item, matched: false, matchConfidence: "none" };
  });
}
