"use client";
import PublicIntake from "../PublicIntake";
import MessageField from "../MessageField";
import IntakeField from "../IntakeField";
export default function CareerForm({ enabled = false }) {
  if (!enabled) return null;
  return <PublicIntake endpoint="/api/careers" title="Contacter notre recrutement"
    instructions="Un message de présentation, sans document joint. Ne transmettez aucune information confidentielle."
    button="Envoyer ma présentation ↗" confirmation="Votre message a été transmis à GlobeSecure.">
    <IntakeField name="name" label="Nom complet" autoComplete="name" required />
    <IntakeField name="email" label="Courriel" type="email" autoComplete="email" required />
    <IntakeField name="city" label="Ville" autoComplete="address-level2" />
    <label>Domaine d'intérêt *<select name="interest" required defaultValue=""><option value="" disabled>Choisir un domaine</option><option value="agent">Agent de sécurité</option><option value="supervision">Supervision</option><option value="operations">Opérations</option><option value="other">Autre</option></select></label>
    <MessageField kind="careers" label="Présentation" />
    <div className="honeypot" aria-hidden="true"><label>Site web<input name="website" tabIndex="-1" autoComplete="off" /></label></div>
    <label className="consent"><input type="checkbox" name="consent" autoComplete="off" required /><span>J'autorise GlobeSecure à utiliser ces renseignements uniquement pour répondre à ma demande. *</span></label>
  </PublicIntake>;
}
