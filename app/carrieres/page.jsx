import Link from "next/link";
import { intakeReady } from "../../lib/intake-config.mjs";
import { SiteHeader, SiteFooter } from "../page";
import CareerForm from "./CareerForm";
import styles from "../soumission/request.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Carrières",
  description: "Préparez votre présentation pour l’équipe de recrutement de GlobeSecure et consultez les modalités de candidature."
};

function Preparation() {
  return <section className={styles.prepare} id="preparation" tabIndex={-1} aria-labelledby="preparation-title">
    <h2 id="preparation-title">Préparer votre présentation</h2>
    <ul>
      <li>Choisissez le domaine qui vous intéresse, par exemple la supervision ou les opérations.</li>
      <li>Décrivez votre expérience et ce qui vous attire dans le travail en sécurité.</li>
      <li>Prévoyez un texte de 20 à 2 000 caractères. Votre ville est facultative.</li>
    </ul>
    <p>Gardez votre CV et vos pièces d’identité. N’inscrivez aucun numéro de permis dans votre message.</p>
    <Link href="/confidentialite">Consulter l’avis de confidentialité</Link>
  </section>;
}

export default function CareersPage() {
  const enabled = intakeReady("CAREERS_TO_EMAIL");
  return <>
    <SiteHeader />
    <main id="contenu" className={styles.page}>
      <section className={styles.hero} data-intake={enabled ? "available" : "unavailable"}>
        <div className="container">
          <Link className={styles.home} href="/">← Accueil</Link>
          <span className="section-kicker">GLOBESECURE / CARRIÈRES</span>
          <h1>Carrières chez <em>GlobeSecure</em></h1>
          <p>{enabled
            ? "Présentez-vous en quelques lignes, sans joindre de CV. Le formulaire nécessite JavaScript."
            : "Les candidatures en ligne sont temporairement indisponibles. Vous pouvez préparer votre présentation sans saisir de renseignements ici."}</p>
          <div className={styles.actions}>
            {enabled && <a className="button button-primary" href="#candidature">
              Accéder au formulaire <span aria-hidden="true">↓</span>
            </a>}
            <a className={enabled ? styles.officeLink : "button button-primary"} href="#preparation">
              Préparer ma présentation <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
      </section>
      <div className={`container ${styles.body}`}>
        {enabled && <section className={styles.form} id="candidature" tabIndex={-1} aria-labelledby="candidature-title">
          <h2 id="candidature-title">Votre candidature</h2>
          <p>Les champs marqués d’un astérisque sont obligatoires. <Link href="/confidentialite">Avis de confidentialité</Link></p>
          <CareerForm enabled={enabled} />
        </section>}
        <div className={styles.side}>
          <Preparation />
          <section aria-labelledby="office-title">
            <h2 id="office-title">Bureau de Montréal</h2>
            <Link href="/contact#coordonnees">Voir l’adresse et les heures de bureau</Link>
          </section>
        </div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
