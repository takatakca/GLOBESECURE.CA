import Link from "next/link";
import { SiteHeader, SiteFooter, Arrow, OfficeData } from "../SiteFrame";
import { officeAddress } from "../../lib/office.mjs";
import { guideCopy, guideEntries, guidePath, guideSchema } from "../../lib/montreal-guide.mjs";
import { languages, serviceNavigation } from "../../lib/service-catalog.mjs";
import { inlineSchema } from "../../lib/service-hierarchy.mjs";
import { navigationCopy } from "../../lib/navigation-copy.mjs";
import { homeCopy } from "../../lib/home.mjs";
import Checklist from "./Checklist";
import Coverage from "./Coverage";
import { coverageCopy } from "../../lib/coverage-copy.mjs";
import { guideFaqSchema, guideFaqTitle, guideQuestions } from "../../lib/guide-faq.mjs";
import styles from "./guide.module.css";

const names = { fr: "Français", en: "English", es: "Español" };

export default function Guide({ lang }) {
  const copy = guideCopy(lang);
  const entries = guideEntries(lang);
  const navigation = serviceNavigation(lang);
  const nav = navigationCopy(lang);
  return <>
    <SiteHeader navigation={navigation} />
    <main className={styles.page} lang={lang} id="contenu" tabIndex={-1}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineSchema(guideSchema(lang)) }} />
      <section className={styles.intro}><div className="container">
        <div className={styles.top}>
          <Link href={navigation.index} hrefLang={lang}>← {nav.allServices}</Link>
          <nav className="home-languages" aria-label={homeCopy(lang).language}>
            {languages.map(other => <Link key={other} lang={other} hrefLang={other} href={guidePath(other)}
              aria-current={other === lang ? "page" : undefined}>{names[other]}</Link>)}
          </nav>
        </div>
        <span className="section-kicker">GLOBESECURE / MONTRÉAL</span>
        <h1>{copy.title}</h1>
        <p>{copy.intro}</p>
        <nav className={styles.sectors} id="secteurs" tabIndex={-1} aria-label={copy.choose}>
          {entries.map(entry => <a href={"#service-" + entry.number} key={entry.key}>
            <span>{entry.number}</span>{entry.title} <span aria-hidden="true">↓</span>
          </a>)}
        </nav>
        <p className={styles.privacy}>{copy.privacy}</p>
        <div className={styles.actions}>
          <a className={styles.detail} href="#heures">{coverageCopy[lang].title} ↓</a>
          <a className={styles.detail} href="#questions">{guideFaqTitle[lang]} <span aria-hidden="true">↓</span></a>
        </div>
      </div></section>
      <div className={"container " + styles.grid}>
        {entries.map(entry => <section key={entry.key} data-sector={entry.key}
          aria-labelledby={"service-" + entry.number} className={styles.card}>
          <span className="service-number">{entry.number} / 06</span>
          <h2 tabIndex={-1} id={"service-" + entry.number}>{entry.title}</h2>
          <Checklist label={copy.checklist} steps={entry.steps} progress={copy.progress} title={entry.title} />
          <div className={styles.actions}>
            <Link className="button button-primary" href={entry.quote} prefetch={false} hrefLang="fr"
              aria-label={copy.quote + " · " + entry.title}>{copy.quote} <Arrow /></Link>
            <Link className={styles.detail} href={entry.href} hrefLang={lang}
              aria-label={copy.details + " · " + entry.title}>{copy.details} <Arrow /></Link>
          </div>
          <a className={styles.back} href="#secteurs">{copy.back} ↑</a>
        </section>)}
      </div>
      <Coverage copy={coverageCopy[lang]} lang={lang} />
      <section className={"container " + styles.questions} aria-labelledby="questions">
        <h2 id="questions" tabIndex={-1}>{guideFaqTitle[lang]}</h2>
        <div>
          {guideQuestions(lang).map(({ question, answer }) => <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>)}
        </div>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineSchema(guideFaqSchema(lang)) }} />
      </section>
      <section className={"container " + styles.office}>
        <h2>{nav.office}</h2>
        <address lang="fr">{officeAddress()}</address>
        <p>{copy.hours}</p>
        <OfficeData />
      </section>
    </main>
    <SiteFooter navigation={navigation} />
  </>;
}
