import { NextResponse } from "next/server";
import { readPublicJsonBody, bodyFailure } from "../../../lib/read-json.mjs";
import { requestIsSameSite } from "../../../lib/origin.mjs";
import { validateCareer } from "../../../lib/careers.mjs";
import { requestRetryAfter } from "../../../lib/rate-limit.mjs";
import { smtpConfig, recipient, sendMail } from "../../../lib/mailer.mjs";
export const runtime = "nodejs";
export async function POST(request) {
  if (!requestIsSameSite(request)) return NextResponse.json({ error: "Origine invalide." }, { status: 403 });
  if (process.env.PRIVACY_POLICY_APPROVED !== "true") return NextResponse.json({ error: "Réception des candidatures non activée." }, { status: 503 });
  if (!smtpConfig().ok || !recipient(process.env.CAREERS_TO_EMAIL)) return NextResponse.json({ error: "Le service de candidature n'est pas encore disponible." }, { status: 503 });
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
  const validated = validateCareer(body);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const { name, email, city, interest, message } = validated.data;
  const content = ["Demande de contact carrière GlobeSecure", "Nom : "+name,"Courriel : "+email,"Ville : "+city,"Intérêt : "+interest,"",message].join("\n");
  const sent = await sendMail({ to: process.env.CAREERS_TO_EMAIL, subject: "Contact carrière GlobeSecure — " + interest, text: content, replyTo: email });
  if (!sent.ok) return NextResponse.json({ error: "Transmission indisponible. Réessayez plus tard." }, { status: 502 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
