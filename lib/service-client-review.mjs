import { validateClientRequest } from "./client-requests.mjs";
import { canActOnServicePage, validServicePage } from "./service-page.mjs";

function active(query, current) {
  return current?.signal?.aborted === false && !current.denied && canActOnServicePage(query, current) &&
    validServicePage(current.page, "/api/client/requests", query);
}

// Review is local. Only the submission handler can allocate an attempt key.
export function beginClientReview(query, current, form) {
  if (!active(query, current) || !form) return null;
  const { service, title, description, consent } = form;
  const validated = validateClientRequest({ service, title, description, consent });
  if (!validated) return null;
  const item = Object.freeze(validated);
  const { signal, page } = current;
  const scope = JSON.stringify([query.status, query.service, query.day, query.path]);
  let open = true;
  return Object.freeze({
    item, signal,
    discard() { open = false; },
    confirm(nextQuery, nextCurrent, nextForm) {
      if (!open) return null;
      open = false;
      if (query !== nextQuery || current !== nextCurrent || page !== current.page || signal !== current.signal ||
          !active(query, current) || scope !== JSON.stringify([query.status, query.service, query.day, query.path]) ||
          nextForm?.consent !== true || nextForm.service !== service || nextForm.title !== title ||
          nextForm.description !== description) return null;
      return { ...item, consent: true };
    }
  });
}
