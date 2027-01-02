import { validateClientRequest } from "./client-requests.mjs";

const same = (a, b) => a.service === b.service && a.title === b.title && a.description === b.description;
const uncertain = () => ({
  error: "Enregistrement non confirmé. Vérifiez la liste. Réessayez sans modifier le texte pour retrouver le reçu.",
  needsChoice: true
});

// The queue owns the in-flight lock. Keep one unconfirmed attempt only
// for the lifetime of this form, without browser storage or automatic POSTs.
export function createServiceSubmission(request = fetch, newKey = () => globalThis.crypto.randomUUID()) {
  let pending = null;
  async function submit({ service, title, description, consent }) {
    const data = validateClientRequest({ service, title, description, consent });
    if (!data) return { error: "Vérifiez le service, l’objet, la description et le consentement.", needsChoice: !!pending };
    if (pending && !same(pending, data)) return {
      error: "Le texte a changé depuis l’envoi non confirmé. Vérifiez la liste avant de préparer une autre demande.",
      needsChoice: true
    };
    const retrying = !!pending;
    if (!pending) {
      try { pending = { ...data, consent: true, attemptId: newKey() }; }
      catch { return { error: "Envoi indisponible. Utilisez un navigateur récent sur une connexion sécurisée." }; }
    }
    try {
      const response = await request("/api/client/requests", {
        method: "POST", credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(pending),
        signal: AbortSignal.timeout(45000)
      });
      const body = await response.json();
      if ([400, 403, 409, 413, 415, 429].includes(response.status)) {
        // A rejection today cannot resolve an earlier lost response.
        if (!retrying) pending = null;
        return {
          error: typeof body?.error === "string" ? body.error : "Enregistrement refusé.",
          needsChoice: !!pending
        };
      }
      const replayed = response.status === 200 && body?.replayed === true;
      const created = response.status === 201 && !body?.replayed;
      if ((!replayed && !created) || typeof body?.request?.id !== "string" ||
          !body.request.id || !same(data, body.request)) {
        return uncertain();
      }
      pending = null;
      return { confirmed: true, replayed };
    } catch {
      return uncertain();
    }
  }
  submit.prepareAnother = () => { pending = null; };
  return submit;
}
