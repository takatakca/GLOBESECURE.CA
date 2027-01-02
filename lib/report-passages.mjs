// Search a folded copy, but keep the original UTF-16 boundaries used by
// String.slice. Combining accents and emoji must remain intact. Lowercasing
// can change length too (for example, a capital dotted I).
const segments = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("fr-CA", { granularity: "grapheme" }) : null;

export const canFindPassages = Boolean(segments);

function fold(value, offsets) {
  let text = "";
  for (const { segment, index } of segments.segment(value)) {
    offsets?.set(text.length, index);
    text += segment.normalize("NFC").toLowerCase();
  }
  offsets?.set(text.length, value.length);
  return text;
}

export function reportPassages(body, term) {
  if (!segments || typeof body !== "string" || typeof term !== "string" ||
      !term.trim() || /[\u0000\p{Cs}]/u.test(body) || /[\u0000\p{Cs}]/u.test(term)) return [];
  const offsets = new Map();
  const text = fold(body, offsets);
  const needle = fold(term.trim());
  const hits = [];
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf(needle, cursor);
    if (start === -1) break;
    const end = start + needle.length;
    if (offsets.has(start) && offsets.has(end)) {
      hits.push({ start: offsets.get(start), end: offsets.get(end) });
      cursor = end;
    } else {
      cursor = start + 1;
    }
  }
  return hits;
}

export function passageIndex(current, count, direction) {
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isInteger(current) ||
      current < -1 || current >= count || ![1, -1].includes(direction)) return -1;
  if (current === -1) return direction === 1 ? 0 : count - 1;
  if (direction === 1) return current + 1 === count ? 0 : current + 1;
  return current === 0 ? count - 1 : current - 1;
}
