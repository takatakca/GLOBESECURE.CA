import { NextResponse } from "next/server";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { validateCareer } from "../../../lib/careers.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { intakeDestination } from "../../../lib/intake-config.mjs";
import { sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
const unavailable = () => NextResponse.json({ error: "Service temporairement indisponible." }, {
  status: 503, headers: { "Cache-Control": "private, no-store" }
});

export async function POST(request) {
  if (!requestIsSameSite(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  const to = intakeDestination("CAREERS_TO_EMAIL");
  if (!to) return unavailable();
  const retryAfter = requestRetryAfter(request, "careers");
  if (retryAfter) return NextResponse.json({ error: "Trop de demandes. Réessayez plus tard." }, {
    status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "private, no-store" }
  });
  let body;
  try { body = await readPublicJsonBody(request); } catch (error) {
    const failure = bodyFailure(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
  if (request.signal?.aborted) return NextResponse.json({ error: "Réception de la demande interrompue." }, { status: 408 });
  // Never redirect an in-flight submission if the destination changes.
  if (intakeDestination("CAREERS_TO_EMAIL") !== to) return unavailable();
  const validated = validateCareer(body);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const { name, email, city, interest, message } = validated.data;
  const content = ["Demande de contact carrière GlobeSecure", "Nom : "+name,"Courriel : "+email,"Ville : "+city,"Intérêt : "+interest,"",message].join("\n");
  const sent = await sendMail({ to, subject: "Contact carrière GlobeSecure — " + interest, text: content, replyTo: email });
  if (!sent.ok) return NextResponse.json({ error: "Transmission indisponible. Réessayez plus tard." }, { status: 502 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
