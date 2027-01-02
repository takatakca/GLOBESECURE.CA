import { requestId } from "./client-requests.mjs";

function subject(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/gu, " ");
}

// Return positions in this page only. A complete reference cannot resolve
// to a different request whose title happens to contain the same UUID.
export function findServiceCards(rows, text) {
  if (!Array.isArray(rows) || rows.length > 200 || typeof text !== "string" || text.length > 280) return null;
  const input = text.trim();
  const reference = requestId(input) ? input.toLowerCase() : null;
  const phrase = subject(input);
  const seen = new Set();
  const matches = [];
  for (const [index, row] of rows.entries()) {
    if (!requestId(row?.id) || typeof row.title !== "string" || !row.title.trim()) return null;
    const id = row.id.toLowerCase();
    if (seen.has(id)) return null;
    seen.add(id);
    if (reference ? reference === id : phrase && subject(row.title).includes(phrase)) matches.push(index);
  }
  return matches;
}
