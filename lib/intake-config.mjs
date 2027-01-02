// Server-side policy shared by page rendering and public POST handlers.
// Importing this module does not load or open an SMTP transport.
import { recipient } from "./mailbox.mjs";

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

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
  if (!recipient(from)) missing.push("CONTACT_FROM_EMAIL");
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

export function intakeDestination(variable, env = process.env) {
  if (variable !== "CONTACT_TO_EMAIL" && variable !== "CAREERS_TO_EMAIL") return "";
  if (env.PRIVACY_POLICY_APPROVED !== "true" || !smtpConfig(env).ok) return "";
  return recipient(env[variable]);
}

export function intakeReady(variable, env = process.env) {
  return Boolean(intakeDestination(variable, env));
}
