import { NextResponse } from "next/server";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { validateContact } from "../../../lib/contact.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { smtpConfig, recipient, sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
export async function POST(request) {
  if (process.env.PRIVACY_POLICY_APPROVED !== "true") return NextResponse.json({ error: "Réception des soumissions non activée." }, { status: 503 });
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
  const validation = validateContact(body);
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });
  const to = recipient(process.env.CONTACT_TO_EMAIL);
  if (!smtpConfig().ok || !to) return NextResponse.json({ error: "Le canal de réception n'est pas encore disponible." }, { status: 503 });
  const { name, email, organization, phone, service, message } = validation.data;
  const text = ["Nouvelle demande GlobeSecure", "", "Nom : " + name, "Courriel : " + email, "Organisation : " + organization, "Téléphone : " + phone, "Mandat : " + service, "", message].join("\n");
  const sent = await sendMail({ to, subject: "Nouvelle soumission GlobeSecure — " + service, text, replyTo: email });
  if (!sent.ok) return NextResponse.json({ error: "Transmission indisponible. Réessayez plus tard." }, { status: 502 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
