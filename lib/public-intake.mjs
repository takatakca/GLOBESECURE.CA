const unconfirmed = "Envoi non confirmé. Votre demande a peut-être déjà été reçue. Vérifiez avant de réessayer.";
const unknown = () => ({ ok: false, uncertain: true, message: unconfirmed });
const refused = message => ({ ok: false, message });

async function transmit(request, endpoint, body, signal) {
  const response = await request(endpoint, {
    method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body, signal
  });
  if (signal.aborted) return unknown();
  switch (response.status) {
    case 201:
      return (await response.json())?.ok === true ? { ok: true } : unknown();
    case 400: {
      const result = await response.json().catch(() => null);
      return refused(typeof result?.error === "string" && result.error ? result.error : "Vérifiez les champs du formulaire.");
    }
    case 403:
    case 415:
      return refused("Demande refusée. Rechargez la page avant de réessayer.");
    case 413:
      return refused("Demande trop volumineuse. Raccourcissez le texte avant de réessayer.");
    case 429:
      return refused("Trop de demandes. Patientez avant de réessayer.");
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

  async function submit(fields) {
    if (state !== "ready") return null;
    if (fields.get("consent") !== "on") return refused("Votre consentement est requis.");
    const body = JSON.stringify({ ...Object.fromEntries(fields), consent: true });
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
