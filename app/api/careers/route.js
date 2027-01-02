import { intakeReply } from "../../../lib/intake-reply.mjs";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { validateCareer } from "../../../lib/careers.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { intakeDestination } from "../../../lib/intake-config.mjs";
import { sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
const unavailable = () => intakeReply(503, { error: "Service temporairement indisponible." });

export async function POST(request) {
  if (!requestIsSameSite(request)) return intakeReply(403, { error: "Origine invalide." });
  const to = intakeDestination("CAREERS_TO_EMAIL");
  if (!to) return unavailable();
  const retryAfter = requestRetryAfter(request, "careers");
  if (retryAfter) return intakeReply(429, { error: "Trop de demandes. Réessayez plus tard." }, retryAfter);
  let body;
  try { body = await readPublicJsonBody(request); } catch (error) {
    const failure = bodyFailure(error);
    return intakeReply(failure.status, { error: failure.message });
  }
  if (request.signal?.aborted) return intakeReply(408, { error: "Réception de la demande interrompue." });
  // Never redirect an in-flight submission if the destination changes.
  if (intakeDestination("CAREERS_TO_EMAIL") !== to) return unavailable();
  const validated = validateCareer(body);
  if (!validated.ok) return intakeReply(400, { error: validated.error });
  const { name, email, city, interest, message } = validated.data;
  const content = ["Demande de contact carrière GlobeSecure", "Nom : "+name,"Courriel : "+email,"Ville : "+city,"Intérêt : "+interest,"",message].join("\n");
  const sent = await sendMail({ to, subject: "Contact carrière GlobeSecure — " + interest, text: content, replyTo: email });
  if (!sent.ok) return intakeReply(502, { error: "Transmission indisponible. Réessayez plus tard." });
  return intakeReply(201, { ok: true });
}
