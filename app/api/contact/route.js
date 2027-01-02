import { NextResponse } from "next/server";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { validateContact } from "../../../lib/contact.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { intakeDestination } from "../../../lib/intake-config.mjs";
import { sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
const unavailable = () => NextResponse.json({ error: "Service temporairement indisponible." }, {
  status: 503, headers: { "Cache-Control": "private, no-store" }
});

export async function POST(request) {
  const to = intakeDestination("CONTACT_TO_EMAIL");
  if (!to) return unavailable();
  if (!requestIsSameSite(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  const retryAfter = requestRetryAfter(request, "quote");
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
  if (intakeDestination("CONTACT_TO_EMAIL") !== to) return unavailable();
  const validation = validateContact(body);
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });
  const { name, email, organization, phone, service, message } = validation.data;
  const text = ["Nouvelle demande GlobeSecure", "", "Nom : " + name, "Courriel : " + email, "Organisation : " + organization, "Téléphone : " + phone, "Mandat : " + service, "", message].join("\n");
  const sent = await sendMail({ to, subject: "Nouvelle soumission GlobeSecure — " + service, text, replyTo: email });
  if (!sent.ok) return NextResponse.json({ error: "Transmission indisponible. Réessayez plus tard." }, { status: 502 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
