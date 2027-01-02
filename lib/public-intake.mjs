import { validateContact } from "./contact.mjs";
import { validateCareer } from "./careers.mjs";
import { DEFAULT_JSON_BYTES } from "./read-json.mjs";
import { PUBLIC_WINDOW_SECONDS } from "./retry-window.mjs";

const unconfirmed = "Envoi non confirmé. Votre demande a peut-être déjà été reçue. Vérifiez avant de réessayer.";
const unknown = () => ({ ok: false, uncertain: true, message: unconfirmed });
const refused = message => ({ ok: false, message });

// Only the fields owned by this form may cross the network. Reject duplicate
// inputs (including consent), and keep the hidden trap out of focus handling.
function prepare(endpoint, fields) {
  const quote = endpoint === "/api/contact";
  const specific = quote ? ["organization", "phone", "service"] : ["city", "interest"];
  const input = {};
  for (const name of ["name", "email", ...specific, "message", "website", "consent"]) {
    const values = fields.getAll(name);
    if (values.length > 1 || (values.length && typeof values[0] !== "string")) {
      return { ...refused("Vérifiez les champs du formulaire."), field: name === "website" ? null : name };
    }
    input[name] = values[0];
  }
  input.consent = input.consent === "on";
  const result = quote ? validateContact(input) : validateCareer(input);
  if (!result.ok) return { ...refused(result.error), field: result.field ?? null };
  const body = JSON.stringify({ ...result.data, consent: true });
  if (new TextEncoder().encode(body).byteLength > DEFAULT_JSON_BYTES) {
    return { ...refused("Le texte est trop volumineux. Raccourcissez votre message."), field: "message" };
  }
  return { ok: true, body };
}

async function transmit(request, endpoint, body, signal) {
  const response = await request(endpoint, {
    method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body, signal
  });
  if (signal.aborted) return unknown();
  switch (response.status) {
    case 201: {
      const receipt = await response.json();
      // Both routes return just { ok: true }. A contradictory receipt
      // cannot establish delivery and must not unlock a second attempt.
      return receipt?.ok === true && !Array.isArray(receipt) &&
        Object.hasOwn(receipt, "ok") && Object.keys(receipt).length === 1
        ? { ok: true } : unknown();
    }
    case 400:
      // Local validation identifies fields. Never display an intermediary's
      // response text, which could include submitted values.
      return refused("Vérifiez les champs du formulaire.");
    case 403:
    case 415:
      return refused("Demande refusée. Rechargez la page avant de réessayer.");
    case 413:
      return refused("Demande trop volumineuse. Raccourcissez le texte avant de réessayer.");
    case 429: {
      const value = response.headers?.get?.("Retry-After");
      const result = refused("Trop de demandes. Patientez avant de réessayer.");
      // Our routes return decimal seconds. Never lock out a form based
      // on an unexpected header from an intermediary.
      return /^[1-9]\d{0,2}$/.test(value) && Number(value) <= PUBLIC_WINDOW_SECONDS
        ? { ...result, retrySeconds: Number(value) } : result;
    }
    case 503:
      return refused("Service temporairement indisponible. Réessayez plus tard.");
    default:
      return unknown();
  }
}

// One instance per mounted form. Only the owning attempt can change the
// latch, even if an interrupted request eventually receives a response.
export function createSubmission(endpoint, request = fetch, clock = globalThis) {
  if (endpoint !== "/api/contact" && endpoint !== "/api/careers") {
    throw new Error("Destination de formulaire inconnue.");
  }
  let state = "ready";
  let interrupt = null;
  let throttled = null;
  const now = () => typeof clock.now === "function" ? clock.now() : Date.now();

  async function submit(fields, onSending) {
    if (state !== "ready") return null;
    if (throttled && now() < throttled.retryAt) return throttled;
    throttled = null;
    const prepared = prepare(endpoint, fields);
    if (!prepared.ok) return prepared;
    const { body } = prepared;
    state = "sending";
    const controller = new AbortController();
    const interrupted = new Promise(resolve => {
      interrupt = () => {
        resolve(unknown());
        controller.abort();
      };
    });
    const timer = clock.setTimeout(interrupt, 45000);
    let result;
    try {
      onSending?.();
      // Bound both headers and body parsing, even for a transport that
      // ignores cancellation. No automatic retry after a lost receipt.
      result = await Promise.race([transmit(request, endpoint, body, controller.signal), interrupted]);
      if (controller.signal.aborted) result = unknown();
    } catch {
      result = unknown();
    } finally {
      clock.clearTimeout(timer);
      interrupt = null;
    }
    state = result.ok ? "sent" : result.uncertain ? "uncertain" : "ready";
    if (result.retrySeconds) {
      const retryAt = now() + result.retrySeconds * 1000;
      const localTime = new Date(Math.ceil(retryAt / 1000) * 1000).toLocaleTimeString("fr-CA", {
        hour: "2-digit", minute: "2-digit", second: "2-digit"
      });
      throttled = { ...refused("Limite atteinte. Vous pourrez réessayer à " + localTime + " (heure locale)."), retryAt };
      return throttled;
    }
    return result;
  }

  submit.interrupt = () => interrupt?.();
  submit.allowRetry = () => {
    if (state !== "uncertain") return false;
    state = "ready";
    return true;
  };
  return submit;
}
