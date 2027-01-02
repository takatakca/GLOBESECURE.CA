import { intakeReply } from "../../../lib/intake-reply.mjs";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { validateContact } from "../../../lib/contact.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { intakeDestination } from "../../../lib/intake-config.mjs";
import { sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
const unavailable = () => intakeReply(503, { error: "Service temporairement indisponible." });

export async function POST(request) {
  const to = intakeDestination("CONTACT_TO_EMAIL");
  if (!to) return unavailable();
  if (!requestIsSameSite(request)) return intakeReply(403, { error: "Origine invalide." });
  const retryAfter = requestRetryAfter(request, "quote");
  if (retryAfter) return intakeReply(429, { error: "Trop de demandes. Réessayez plus tard." }, retryAfter);
  let body;
  try { body = await readPublicJsonBody(request); } catch (error) {
    const failure = bodyFailure(error);
    return intakeReply(failure.status, { error: failure.message });
  }
  if (request.signal?.aborted) return intakeReply(408, { error: "Réception de la demande interrompue." });
  // Never redirect an in-flight submission if the destination changes.
  if (intakeDestination("CONTACT_TO_EMAIL") !== to) return unavailable();
  const validation = validateContact(body);
  if (!validation.ok) return intakeReply(400, { error: validation.error });
  const { name, email, organization, phone, service, message } = validation.data;
  const text = ["Nouvelle demande GlobeSecure", "", "Nom : " + name, "Courriel : " + email, "Organisation : " + organization, "Téléphone : " + phone, "Mandat : " + service, "", message].join("\n");
  const sent = await sendMail({ to, subject: "Nouvelle soumission GlobeSecure — " + service, text, replyTo: email });
  if (!sent.ok) return intakeReply(502, { error: "Transmission indisponible. Réessayez plus tard." });
  return intakeReply(201, { ok: true });
}
