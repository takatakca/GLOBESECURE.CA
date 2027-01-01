"use client";
import PublicIntake from "../PublicIntake";
const SERVICE_OPTIONS = [
  ["", "Sélectionner un service"],
  ["evenementiel", "Sécurité événementielle"],
  ["sante", "Sécurité hospitalière"],
  ["entreprises", "Sécurité d’entreprise"],
  ["chantiers", "Surveillance de chantiers"],
  ["commerces", "Sécurité des commerces"],
  ["alarmes", "Réponse aux alarmes"],
  ["autre", "Autre mandat"]
];
export default function QuoteForm({ enabled = false }) {
  if (!enabled) return <div className="quote-form quote-unavailable" role="status"><h3>Demandes en ligne temporairement indisponibles</h3><p>Le service de réception des soumissions est en cours de configuration. Aucun renseignement ne peut être transmis par ce formulaire actuellement.</p></div>;
  return <PublicIntake endpoint="/api/contact" title="Décrivez votre besoin"
    instructions="Les champs obligatoires sont marqués d’un astérisque."
    button="Transmettre la demande ↗" confirmation="Votre demande a été transmise. Merci de votre confiance.">
    <div className="form-grid">
      <label>Nom complet *<input name="name" maxLength="100" autoComplete="name" required /></label>
      <label>Adresse courriel *<input name="email" type="email" maxLength="254" autoComplete="email" required /></label>
      <label>Organisation<input name="organization" maxLength="120" autoComplete="organization" /></label>
      <label>Téléphone<input name="phone" type="tel" maxLength="35" autoComplete="tel" /></label>
      <label className="span-2">Type de mandat *<select name="service" required>{SERVICE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="span-2">Votre demande *<textarea name="message" minLength="15" maxLength="3000" rows="5" required placeholder="Type de lieu, période approximative et nature générale du besoin. Aucune information confidentielle."/></label>
    </div>
    <div className="honeypot" aria-hidden="true">
      <label>Site Web<input name="website" tabIndex="-1" autoComplete="off" /></label>
    </div>
    <label className="consent"><input type="checkbox" name="consent" required /> <span>J’accepte que GlobeSecure utilise ces renseignements pour me répondre. *</span></label>
  </PublicIntake>;
}
