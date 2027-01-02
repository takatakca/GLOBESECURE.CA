import { requestId, validateClientRequest, validateRequestDecision } from "./client-requests.mjs";
import { exact, instant, jsonResponse, withServiceDeadline } from "./service-transport.mjs";

const same = (a, b) => a.service === b.service && a.title === b.title && a.description === b.description;
const uncertain = () => ({
  error: "Enregistrement non confirmé. Vérifiez la liste. Réessayez sans modifier le texte pour retrouver le reçu.",
  needsChoice: true
});

const refusals = new Map([
  [400, "Vérifiez les renseignements de la demande."],
  [403, "Accès refusé. Vérifiez vos droits avant de réessayer."],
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
      if (refusals.has(status)) {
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
  const row = body.request;
  return exact(row, ["id", "service", "title", "description", "status", "created_at", "updated_at"]) &&
    requestId(row.id) && same(pending, row) && instant(row.created_at) && instant(row.updated_at) &&
    (row.status === "submitted" || (replayed && ["acknowledged", "closed"].includes(row.status)));
}

// Only the transition available on the displayed request can be submitted.
// Its returned id and status must agree before reporting success.
export async function saveServiceDecision(input, rows, { request = fetch, clock, signal } = {}) {
  const decision = validateRequestDecision(input);
  if (!decision || !Array.isArray(rows) || !rows.some(row => row?.id === decision.id && row.status === decision.from)) {
    return { error: "Décision indisponible. Actualisez la liste des demandes." };
  }
  const result = await write("PATCH", { id: decision.id, action: decision.action }, { request, clock, signal });
  if (result?.error) return { error: result.error };
  const row = result?.body?.request;
  if (!exact(result?.body, ["request"]) || !exact(row, ["id", "status", "updated_at"]) ||
      row.id !== decision.id || row.status !== decision.status || !instant(row.updated_at)) {
    return { error: "Décision non confirmée. Vérifiez la liste avant de réessayer." };
  }
  return { confirmed: true };
}

// Keep one unconfirmed attempt only for the lifetime of this form, without
// browser storage or automatic POSTs. A late result cannot clear a newer key.
export function createServiceSubmission(request = fetch, newKey = () => globalThis.crypto.randomUUID(), clock) {
  let pending = null;
  let busy = false;
  async function submit({ service, title, description, consent }, { signal } = {}) {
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
      if (!result) return uncertain();
      if (result.error) {
        // A rejection today cannot resolve an earlier lost response. A
        // conflict also requires review even on the first visible attempt.
        if (!retrying && result.status !== 409) pending = null;
        return { error: result.error, needsChoice: !!pending };
      }
      const replayed = result.status === 200;
      if (!matchesSubmission(result.body, pending, replayed)) return uncertain();
      pending = null;
      return { confirmed: true, replayed };
    } finally {
      busy = false;
    }
  }
  submit.prepareAnother = () => { if (!busy) pending = null; };
  return submit;
}
