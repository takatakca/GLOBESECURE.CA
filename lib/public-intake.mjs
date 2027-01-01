const unconfirmed = "Envoi non confirmé. Votre demande a peut-être déjà été reçue. Vérifiez avant de réessayer.";

// One instance per form. The latch takes effect before the next render,
// including two submit events in the same turn of the browser event loop.
export function createSubmission(endpoint, request = fetch) {
  if (endpoint !== "/api/contact" && endpoint !== "/api/careers") {
    throw new Error("Destination de formulaire inconnue.");
  }
  let locked = false;
  return async function submit(fields) {
    if (locked) return null;
    locked = true;
    let accepted = false;
    try {
      const data = Object.fromEntries(fields);
      data.consent = fields.get("consent") === "on";
      if (!data.consent) return { ok: false, message: "Votre consentement est requis." };
      const response = await request(endpoint, {
        method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await response.json();
      if (response.status === 201 && result?.ok === true) {
        accepted = true;
        return { ok: true };
      }
      if (response.status === 400 && typeof result?.error === "string") {
        return { ok: false, message: result.error };
      }
      if (response.status === 429) {
        return { ok: false, message: "Trop de demandes. Patientez avant de réessayer." };
      }
      if (response.status === 503) {
        return { ok: false, message: "Service temporairement indisponible. Réessayez plus tard." };
      }
      return { ok: false, message: unconfirmed };
    } catch {
      return { ok: false, message: unconfirmed };
    } finally {
      locked = accepted;
    }
  };
}
