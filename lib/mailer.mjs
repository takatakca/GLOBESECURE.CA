// Transport courriel GlobeSecure — SMTP seulement (directive du propriétaire, 2026-12-06 : Resend refusé).
// Aucune valeur secrète n'est écrite ici : tout vient des variables d'environnement côté serveur.
import nodemailer from "nodemailer";

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);
const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/**
 * Lit et valide la configuration SMTP. Retourne { ok:false, missing:[...] } si incomplète :
 * les routes répondent alors 503 (fermé par défaut), sans perte silencieuse.
 *
 * SMTP_TLS_MODE : "implicit" (port 465), "starttls" (STARTTLS obligatoire, défaut) ou
 * "none" — refusé sauf pour un relais local (127.0.0.1/localhost), afin qu'aucun mot de passe
 * ne transite en clair sur le réseau.
 */
export function smtpConfig(env = process.env) {
  const host = (env.SMTP_HOST || "").trim();
  const port = Number(env.SMTP_PORT || 0);
  const mode = (env.SMTP_TLS_MODE || "starttls").trim();
  const user = (env.SMTP_USER || "").trim();
  const pass = env.SMTP_PASSWORD || "";
  const from = (env.CONTACT_FROM_EMAIL || "").trim();
  const missing = [];
  if (!host) missing.push("SMTP_HOST");
  if (!Number.isInteger(port) || port < 1 || port > 65535) missing.push("SMTP_PORT");
  if (!from || !ADDRESS.test(from)) missing.push("CONTACT_FROM_EMAIL");
  if (!["implicit", "starttls", "none"].includes(mode)) missing.push("SMTP_TLS_MODE");
  if (mode === "none" && !LOOPBACK.has(host)) missing.push("SMTP_TLS_MODE (none interdit hors relais local)");
  if ((user && !pass) || (!user && pass)) missing.push("SMTP_USER/SMTP_PASSWORD (les deux ou aucun)");
  if (missing.length) return { ok: false, missing };
  return {
    ok: true,
    from,
    transport: {
      host,
      port,
      secure: mode === "implicit",
      requireTLS: mode === "starttls",
      ignoreTLS: mode === "none",
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true }
    }
  };
}

/** Destinataire validé (une seule adresse, sans en-tête injectable). */
export function recipient(value) {
  const address = typeof value === "string" ? value.trim() : "";
  return ADDRESS.test(address) ? address : "";
}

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

/** Même décision pour la page (formulaire actif) et l'API (503 sinon). */
export function intakeReady(destinationVariable, env = process.env) {
  return env.PRIVACY_POLICY_APPROVED === "true" && smtpConfig(env).ok && Boolean(recipient(env[destinationVariable]));
}
