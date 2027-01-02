import { homePath } from "../lib/home.mjs";
import { catalog, languages, servicePath } from "../lib/service-catalog.mjs";
import styles from "./not-found.module.css";

export const metadata = {
  title: "404 · Page introuvable",
  robots: { index: false, follow: true }
};

const copy = {
  fr: {
    name: "Français", title: "Page introuvable", home: "Accueil",
    catalog: "Comparer les services", direct: "Choisir un service"
  },
  en: {
    name: "English", title: "Page not found", home: "Home",
    catalog: "Compare services", direct: "Choose a service"
  },
  es: {
    name: "Español", title: "Página no encontrada", home: "Inicio",
    catalog: "Comparar servicios", direct: "Elegir un servicio"
  }
};

// An unmatched route need not have a language segment. Offer the same
// published destinations without reading the address or sending a referrer.
function RecoveryLinks({ lang }) {
  const text = copy[lang];
  const heading = "recovery-" + lang;
  return <nav lang={lang} aria-labelledby={heading}>
    <span className="section-kicker">{text.name}</span>
    <h2 id={heading}>{text.title}</h2>
    <a href={homePath(lang)} hrefLang={lang} rel="noreferrer">
      {text.home} <span aria-hidden="true">↗</span>
    </a>
    <a href={servicePath(lang)} hrefLang={lang} rel="noreferrer">
      {text.catalog} <span aria-hidden="true">↗</span>
    </a>
    <details>
      <summary>{text.direct}</summary>
      <ul>
        {catalog(lang).map(({ key, label }) => <li key={key}>
          <a href={servicePath(lang, key)} hrefLang={lang} rel="noreferrer">{label}</a>
        </li>)}
      </ul>
    </details>
  </nav>;
}

export default function NotFound() {
  return <main id="contenu" tabIndex={-1} data-recovery="true" className={styles.page}>
    <div className="container">
      <div className={styles.brand}>GLOBE<span>SECURE</span></div>
      <h1>404</h1>
      <div className={styles.choices}>
        {languages.map(lang => <RecoveryLinks key={lang} lang={lang} />)}
      </div>
    </div>
  </main>;
}
