import { requestId, validateClientRequest, validateRequestDecision } from "./client-requests.mjs";
import { exact, instant, serviceChronology, jsonResponse, wholeResponse, withServiceDeadline } from "./service-transport.mjs";

const same = (a, b) => a.service === b.service && a.title === b.title && a.description === b.description;
const uncertain = () => ({
  error: "Enregistrement non confirmé. Vous pouvez vérifier le reçu sans envoyer de nouvelle demande.",
  needsChoice: true
});

const refusals = new Map([
  [400, "Vérifiez les renseignements de la demande."],
  [409, "Cette demande a changé. Vérifiez la liste avant de continuer."],
  [413, "Demande trop volumineuse. Raccourcissez votre texte."],
  [415, "Format de demande refusé."],
  [429, "Maximum de 10 demandes par 24 h atteint pour ce compte."]
]);

async function write(method, data, { request, clock, signal }) {
  const url = method === "POST" ? "/api/client/requests" : "/api/supervision/requests";
  try {
    return await withServiceDeadline(async active => {
      const response = await request(url, {
        method, credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal: active
      });
      if (active.aborted || response.redirected) return null;
      const { status } = response;
      if (status === 401 || status === 403) return { denied: true, complete: wholeResponse(response) };
      if (refusals.has(status)) {
        if (!wholeResponse(response)) return null;
        const error = method === "PATCH" && [413, 429].includes(status)
          ? "Décision refusée. Vérifiez la liste avant de réessayer." : refusals.get(status);
        return { status, error };
      }
      if ((status !== 200 && !(method === "POST" && status === 201)) || !jsonResponse(response)) return null;
      const body = await response.json();
      return active.aborted ? null : { status, body };
    }, 45000, { signal, clock });
  } catch {
    return null;
  }
}

function matchesSubmission(body, pending, replayed) {
  const keys = replayed ? ["request", "attemptId", "replayed"] : ["request", "attemptId"];
  if (!exact(body, keys) || body.attemptId !== pending.attemptId || (replayed && body.replayed !== true)) return false;
  return matchesRequest(body.request, pending, replayed);
}

function matchesRequest(row, pending, allowLaterStatus) {
  return exact(row, ["id", "service", "title", "description", "status", "created_at", "updated_at"]) &&
    requestId(row.id) && same(pending, row) && serviceChronology(row.created_at, row.updated_at) &&
    (row.status === "submitted" || (allowLaterStatus && ["acknowledged", "closed"].includes(row.status)));
}

// Keep the receipt correlation local. The key, text and receipt status do
// not belong to the card shown after a fresh authorized page read.
const cardMarker = row => ({ id: row.id, createdAt: row.created_at });
const found = card => ({
  received: true, needsChoice: true,
  ...(card ? { card } : {}),
  message: "Reçu retrouvé pour l’envoi précédent. La demande a été enregistrée. Vos modifications locales restent dans le formulaire.",
});

async function readReceipt(pending, { request, signal, clock }) {
  return withServiceDeadline(async active => {
    const response = await request("/api/client/requests/receipt", {
      method: "GET", signal: active, mode: "same-origin", credentials: "same-origin",
      cache: "no-store", redirect: "error", headers: { "X-Request-Attempt": pending.attemptId },
    });
    if (active.aborted || response.redirected) return null;
    if (response.status === 401 || response.status === 403) return "denied";
    if (response.status !== 200 || !jsonResponse(response)) return null;
    const data = await response.json();
    if (active.aborted || !exact(data, ["attemptId", "request"]) || data.attemptId !== pending.attemptId) return null;
    if (data.request === null) return "absent";
    return matchesRequest(data.request, pending, true) ? cardMarker(data.request) : null;
  }, 15000, { signal, clock });
}

// Only the transition available on the displayed request can be submitted.
// Its returned id and status must agree before reporting success.
export async function saveServiceDecision(input, rows, { request = fetch, clock, signal } = {}) {
  const decision = validateRequestDecision(input);
  const displayed = decision && Array.isArray(rows) &&
    rows.find(row => row?.id === decision.id && row.status === decision.from);
  // Capture the bound before awaiting the write. A late response cannot
  // borrow an earlier timestamp from a replacement or edited row.
  const previous = displayed?.updated_at;
  if (!instant(previous)) {
    return { error: "Décision indisponible. Actualisez la liste des demandes." };
  }
  const result = await write("PATCH", { id: decision.id, action: decision.action }, { request, clock, signal });
  if (result?.denied) return { denied: true, error: "Accès aux demandes refusé." };
  const lookup = { id: decision.id, action: decision.action };
  if (result?.error) return result.status === 409
    ? { error: result.error, lookup } : { error: result.error };
  const row = result?.body?.request;
  if (!exact(result?.body, ["request"]) || !exact(row, ["id", "status", "updated_at"]) ||
      row.id !== decision.id || row.status !== decision.status || !serviceChronology(previous, row.updated_at)) {
    return { error: "Décision non confirmée. Vérifiez l’état de la demande avant de réessayer.", lookup };
  }
  return { confirmed: true };
}

// A GET can establish the latest state, never which reviewer changed it.
export async function readDecisionState(lookup, { request = fetch, signal, clock } = {}) {
  const decision = validateRequestDecision(lookup);
  if (!decision || signal?.aborted) return null;
  const id = decision.id.toLowerCase();
  try {
    return await withServiceDeadline(async active => {
      const response = await request("/api/supervision/requests/state", {
        method: "GET", signal: active, mode: "same-origin", credentials: "same-origin",
        cache: "no-store", redirect: "error", headers: { "X-Service-Request": id }
      });
      if (active.aborted) return null;
      if (response.status === 401 || response.status === 403) return { denied: true };
      if (response.status !== 200 || !jsonResponse(response)) return null;
      const body = await response.json();
      if (active.aborted || !exact(body, ["request"])) return null;
      const row = body.request;
      if (row === null) return { missing: true };
      if (!exact(row, ["id", "status", "updated_at"]) || row.id !== id || !instant(row.updated_at) ||
          !["submitted", "acknowledged", "closed"].includes(row.status)) return null;
      return { status: row.status, updatedAt: row.updated_at };
    }, 15000, { signal, clock });
  } catch {
    return null;
  }
}

// Keep one unconfirmed attempt only for the lifetime of this form, without
// browser storage or automatic POSTs. A late result cannot clear a newer key.
export function createServiceSubmission(request = fetch, newKey = () => globalThis.crypto.randomUUID(), clock) {
  let pending = null;
  let received = false;
  let busy = false;
  async function submit({ service, title, description, consent }, { signal } = {}) {
    if (received) return found();
    if (busy || signal?.aborted) return { error: "Envoi indisponible.", needsChoice: !!pending };
    const data = validateClientRequest({ service, title, description, consent });
    if (!data) return { error: "Vérifiez le service, l’objet, la description et le consentement.", needsChoice: !!pending };
    if (pending && !same(pending, data)) return {
      error: "Le texte a changé depuis l’envoi non confirmé. Vérifiez la liste avant de préparer une autre demande.",
      needsChoice: true
    };
    const retrying = !!pending;
    if (!pending) {
      try {
        const candidate = validateClientRequest({ ...data, consent: true, attemptId: newKey() });
        if (!candidate) throw new Error("Invalid attempt");
        pending = { ...candidate, consent: true };
      }
      catch { return { error: "Envoi indisponible. Utilisez un navigateur récent sur une connexion sécurisée." }; }
    }
    busy = true;
    try {
      const result = await write("POST", pending, { request, clock, signal });
      if (!result || signal?.aborted) return uncertain();
      if (result.denied) {
        // An earlier delivery or a partial refusal is still unresolved.
        if (!retrying && result.complete) pending = null;
        return { denied: true, error: "Accès aux demandes refusé.", needsChoice: !!pending };
      }
      if (result.error) {
        // A rejection today cannot resolve an earlier lost response. A
        // conflict also requires review even on the first visible attempt.
        if (!retrying && result.status !== 409) pending = null;
        return { error: result.error, needsChoice: !!pending };
      }
      const replayed = result.status === 200;
      if (!matchesSubmission(result.body, pending, replayed)) return uncertain();
      pending = null;
      return { confirmed: true, replayed, card: cardMarker(result.body.request) };
    } finally {
      busy = false;
    }
  }
  // Compare with the original in-memory submission, never the fields the
  // client may have edited since. A verified read discards the private copy
  // but still requires an explicit choice before a new request can start.
  submit.checkReceipt = async ({ signal } = {}) => {
    if (received) return found();
    if (busy || !pending || signal?.aborted) return null;
    busy = true;
    let outcome = null;
    try {
      outcome = await readReceipt(pending, { request, signal, clock });
    } catch {
      // An unreadable response is not proof that the request is missing.
    } finally {
      busy = false;
    }
    if (signal?.aborted) return null;
    if (outcome === "denied") return { denied: true, error: "Accès aux demandes refusé.", needsChoice: true };
    if (outcome?.id) {
      pending = null;
      received = true;
      return found(outcome);
    }
    if (outcome === "absent") return {
      needsChoice: true,
      message: "Aucun reçu pour le moment. La demande peut encore être en cours. Vérifiez de nouveau avant tout autre envoi.",
    };
    return { needsChoice: true, error: "Vérification du reçu impossible. La tentative précédente reste en attente." };
  };
  // Restore only the choice after a new authorized read, never the text,
  // the attempt identifier or a replay of the original submission.
  submit.recovery = () => {
    if (pending) return uncertain();
    if (received) return { received: true, needsChoice: true, message: "Vérifiez vos demandes avant de poursuivre." };
    return null;
  };
  submit.prepareAnother = () => {
    if (!busy) {
      pending = null;
      received = false;
    }
  };
  return submit;
}
