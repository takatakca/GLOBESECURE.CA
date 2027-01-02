import { archivePageSize } from "./report-page.mjs";

const published = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "long", day: "numeric",
  hour: "2-digit", minute: "2-digit", timeZoneName: "short"
});

export function publicationLabel(value) {
  return published.format(new Date(value));
}

// These keys only move focus within the loaded page. Native button
// activation and tab order remain available independently of the shortcuts.
export function reportTarget(key, index, count) {
  if (!Number.isInteger(count) || count < 1 || count > archivePageSize ||
      !Number.isInteger(index) || index < 0 || index >= count) return null;
  switch (key) {
    case "ArrowDown": return (index + 1) % count;
    case "ArrowUp": return (index + count - 1) % count;
    case "Home": return 0;
    case "End": return count - 1;
    default: return null;
  }
}
