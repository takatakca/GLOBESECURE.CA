"use client";
import PublicIntake from "../PublicIntake";
import MessageField from "../MessageField";
import IntakeField from "../IntakeField";
import { serviceOptions } from "../../lib/quote-services.mjs";

export default function QuoteForm({ enabled = false, service = "" }) {
  if (!enabled) return <div className="quote-form quote-unavailable" role="status"><h3>Demandes en ligne temporairement indisponibles</h3><p>Le service de réception des soumissions est en cours de configuration. Aucun renseignement ne peut être transmis par ce formulaire actuellement.</p></div>;
  return <PublicIntake endpoint="/api/contact" service={service} title="Décrivez votre besoin"
    instructions="Les champs obligatoires sont marqués d’un astérisque."
    button="Transmettre la demande ↗" confirmation="Votre demande a été transmise. Merci de votre confiance.">
    <div className="form-grid">
      <IntakeField name="name" label="Nom complet" autoComplete="name" required />
      <IntakeField name="email" label="Adresse courriel" type="email" autoComplete="email" required />
      <IntakeField name="organization" label="Organisation" autoComplete="organization" />
      <IntakeField name="phone" label="Téléphone" type="tel" autoComplete="tel" />
      <label className="span-2">Type de mandat *
        <select key={service} name="service" defaultValue={service} required>
          <option value="">Sélectionner un service</option>
          {serviceOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {service && <span>Vérifiez le service proposé. Vous pouvez le modifier.</span>}
      </label>
      <MessageField kind="contact" className="span-2" label="Votre demande"
        placeholder="Type de lieu, période approximative et nature générale du besoin. Aucune information confidentielle." />
    </div>
    <div className="honeypot" aria-hidden="true">
      <label>Site Web<input name="website" tabIndex="-1" autoComplete="off" /></label>
    </div>
    <label className="consent"><input type="checkbox" name="consent" autoComplete="off" required /> <span>J’accepte que GlobeSecure utilise ces renseignements pour me répondre. *</span></label>
  </PublicIntake>;
}
