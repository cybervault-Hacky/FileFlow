export type ParseResult =
  | { ok: true; pages: number[]; ranges: [number, number][] }
  | { ok: false; error: string };

const EXAMPLE = "Use a format like 1-3, 5, 8-10.";

/** Parse a 1-based page selection ("1-3", "1,3,5", "2-5,8,10-12").
 *  Requested order is preserved. Duplicates, reversed ranges, empty
 *  tokens and out-of-range pages are rejected with specific messages. */
export function parsePageRanges(input: string, totalPages: number): ParseResult {
  const text = input.trim();
  if (!text)
    return { ok: false, error: `Enter at least one page. ${EXAMPLE}` };
  if (totalPages < 1)
    return { ok: false, error: "This document has no pages to extract." };

  const pages: number[] = [];
  const ranges: [number, number][] = [];
  const seen = new Set<number>();

  for (const rawToken of text.split(",")) {
    const token = rawToken.trim();
    if (!token)
      return { ok: false, error: `Check the commas \u2014 ${EXAMPLE.toLowerCase()}` };

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    const singleMatch = /^(\d+)$/.exec(token);
    let start: number;
    let end: number;
    if (rangeMatch) {
      start = Number(rangeMatch[1]);
      end = Number(rangeMatch[2]);
    } else if (singleMatch) {
      start = end = Number(singleMatch[1]);
    } else {
      return { ok: false, error: `\u201C${token}\u201D isn\u2019t a page number or range. ${EXAMPLE}` };
    }

    if (start < 1 || end < 1)
      return { ok: false, error: "Page numbers start at 1." };
    if (start > end)
      return { ok: false, error: `\u201C${token}\u201D is backwards \u2014 ranges go low to high (e.g. 3-5).` };
    if (end > totalPages)
      return {
        ok: false,
        error: `Page ${end} doesn\u2019t exist \u2014 this document has ${totalPages} page${totalPages === 1 ? "" : "s"}.`,
      };

    ranges.push([start, end]);
    for (let p = start; p <= end; p++) {
      if (seen.has(p))
        return { ok: false, error: `Page ${p} is selected more than once. Each page can be extracted once.` };
      seen.add(p);
      pages.push(p);
    }
  }

  if (!pages.length)
    return { ok: false, error: `Enter at least one page. ${EXAMPLE}` };
  return { ok: true, pages, ranges };
}
