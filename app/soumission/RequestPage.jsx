import Link from "next/link";
import { intakeReady } from "../../lib/intake-config.mjs";
import { quoteOrigin } from "../../lib/quote-services.mjs";
import { SiteHeader, SiteFooter } from "../page";
import QuoteForm from "./QuoteForm";
import styles from "./request.module.css";

function Office() {
  return <section className={styles.office} id="coordonnees" tabIndex={-1} aria-labelledby="office-title">
    <span className="section-kicker">SIÈGE SOCIAL</span>
    <h2 id="office-title">Bureau de Montréal</h2>
    <address>7405B Rue Vérité<br />Montréal, Québec</address>
    <h3>Heures de bureau</h3>
    <p>Du lundi au vendredi, de <time dateTime="08:00">8 h</time> à <time dateTime="18:00">18 h</time>.</p>
    <p>La disponibilité du service de répartition 24 h sur 24 et 7 jours sur 7 est à confirmer pour chaque mandat.</p>
  </section>;
}

function Preparation() {
  return <section className={styles.prepare} aria-labelledby="prepare-title">
    <h2 id="prepare-title">Préparer votre demande</h2>
    <ul>
      <li>Indiquez le type de lieu ou d’événement.</li>
      <li>Précisez la période et les horaires souhaités.</li>
      <li>Résumez le service recherché en quelques mots.</li>
    </ul>
    <p>Gardez vos codes d’accès, vos plans et toute autre information confidentielle hors du message.</p>
    <Link href="/confidentialite">Consulter l’avis de confidentialité</Link>
  </section>;
}

export default function RequestPage({ contact = false, service = "" }) {
  // Reuse the exact same decision for the first link and the form below it.
  const enabled = intakeReady("CONTACT_TO_EMAIL");
  const origin = contact ? null : quoteOrigin(service);
  return <>
    <SiteHeader />
    <main id="contenu" className={styles.page}>
      <section className={styles.hero} data-intake={enabled ? "available" : "unavailable"}>
        <div className="container">
          <Link className={styles.home} href="/">← Accueil</Link>
          <span className="section-kicker">{contact ? "GLOBESECURE / CONTACT" : "CONTACT / PROJET"}</span>
          <h1>{contact ? <>Contacter <em>GlobeSecure</em></> : <>Demander une <em>soumission</em></>}</h1>
          <p>{enabled ? "Le formulaire est disponible en ligne. JavaScript est nécessaire pour le remplir."
            : "Les demandes en ligne sont temporairement indisponibles. Aucun renseignement ne peut être transmis ici."}</p>
          <div className={styles.actions}>
            {enabled && <a className="button button-primary" href="#demande">
              Accéder au formulaire <span aria-hidden="true">↓</span>
            </a>}
            <a className={enabled ? styles.officeLink : "button button-primary"} href="#coordonnees">
              Adresse et heures de bureau <span aria-hidden="true">↓</span>
            </a>
            {!enabled && !origin && <Link className={styles.officeLink} href="/services">Voir les services <span aria-hidden="true">↗</span></Link>}
          </div>
          {origin && <aside className={styles.origin} data-quote-origin={origin.code} aria-label="Service de référence">
            <div>
              <span>Service de référence</span>
              <strong>{origin.label}</strong>
            </div>
            <Link href={origin.href} hrefLang="fr" prefetch={false} rel="noreferrer"
              aria-label={"Revoir la fiche · " + origin.label}>
              Revoir la fiche <span aria-hidden="true">↗</span>
            </Link>
          </aside>}
        </div>
      </section>
      <div className={`container ${styles.body}`}>
        {enabled ? <>
          <section className={styles.form} id="demande" tabIndex={-1} aria-label="Demande de soumission">
            <h2>Votre demande</h2>
            <p>Évitez les renseignements confidentiels. <Link href="/confidentialite">Avis de confidentialité</Link></p>
            <QuoteForm enabled={enabled} service={origin?.code ?? ""} />
          </section>
          <div className={styles.side}>
            {contact ? <Office /> : <Preparation />}
            {contact ? <Preparation /> : <Office />}
          </div>
        </> : <><Office /><Preparation /></>}
      </div>
    </main>
    <SiteFooter />
  </>;
}
