// Transport courriel GlobeSecure — SMTP seulement (directive du propriétaire, 2026-12-06 : Resend refusé).
// Aucune valeur secrète n'est écrite ici : tout vient des variables d'environnement côté serveur.
import nodemailer from "nodemailer";
import { recipient } from "./mailbox.mjs";
import { smtpConfig } from "./intake-config.mjs";
export { recipient, smtpConfig };
export { intakeReady } from "./intake-config.mjs";

/**
 * Envoie un message texte. Renvoie { ok:true, messageId } seulement si le relais SMTP
 * a accepté au moins un destinataire et n'en a rejeté aucun.
 */
export async function sendMail({ to, subject, text, replyTo }, env = process.env, factory = nodemailer.createTransport) {
  const config = smtpConfig(env);
  if (!config.ok) return { ok: false, reason: "not_configured" };
  const target = recipient(to);
  if (!target) return { ok: false, reason: "not_configured" };
  const safeSubject = String(subject || "").replace(/[\r\n]+/g, " ").slice(0, 200);
  const transporter = factory(config.transport);
  try {
    const info = await transporter.sendMail({
      from: config.from,
      to: target,
      replyTo: recipient(replyTo) || undefined,
      subject: safeSubject,
      text: String(text || "")
    });
    const accepted = Array.isArray(info?.accepted) ? info.accepted.length : 0;
    const rejected = Array.isArray(info?.rejected) ? info.rejected.length : 0;
    if (accepted < 1 || rejected > 0) return { ok: false, reason: "rejected" };
    return { ok: true, messageId: info.messageId };
  } catch {
    return { ok: false, reason: "transport_error" };
  } finally {
    if (typeof transporter.close === "function") transporter.close();
  }
}
