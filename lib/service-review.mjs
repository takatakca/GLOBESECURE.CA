import { canActOnServicePage, validServicePage } from "./service-page.mjs";

// The author is an opaque subject. Keep whitespace, bidi controls and
// literal backslashes distinguishable even when HTML collapses spaces.
export function serviceAuthorLabel(subject) {
  return subject.replace(/[\\\p{White_Space}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{M}]/gu,
    value => "\\u{" + value.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "}");
}

function selectable(query, current, row) {
  return current?.signal?.aborted === false && canActOnServicePage(query, current) &&
    validServicePage(current.page, "/api/supervision/requests", query) &&
    current.page.requests.includes(row);
}

// This only binds the UI's confirmation to what was shown. The server
// remains responsible for authorizing and applying the transition.
export function beginServiceReview(query, current, row) {
  if (!selectable(query, current, row) || row.status === "closed") return null;
  const { signal, page } = current;
  const { status, service, day } = query;
  const path = query.path.slice();
  const item = Object.freeze({ ...row });
  const action = item.status === "submitted" ? "acknowledge" : "close";
  let active = true;
  return Object.freeze({
    signal, item, action,
    discard() { active = false; },
    confirm(nextQuery, nextCurrent) {
      if (!active) return null;
      active = false;
      if (nextQuery !== query || nextCurrent !== current || current.page !== page ||
          current.signal !== signal || !selectable(query, current, row) ||
          query.status !== status || query.service !== service || query.day !== day ||
          query.path.length !== path.length || path.some((id, index) => query.path[index] !== id) ||
          Object.keys(item).some(key => row[key] !== item[key])) return null;
      return { id: item.id, action };
    }
  });
}
