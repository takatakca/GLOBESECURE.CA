import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../SiteFrame";
import { guideCopy, guidePath } from "../../lib/montreal-guide.mjs";
import { quoteHelp, quotePlan } from "../../lib/quote-plan.mjs";
import QuoteDraft from "./QuoteDraft";
import ServiceComparison from "./ServiceComparison";
import { comparisonCopy, comparisonOptions } from "../../lib/service-comparison.mjs";
import { faqSchema, questionsFor } from "../../lib/service-faq.mjs";
import { catalogCollection, catalogTitle, catalogTrail, inlineSchema } from "../../lib/service-hierarchy.mjs";
import {
  alternates, catalog, languages, serviceContactPath, serviceForSlug, serviceNavigation, servicePath, serviceSchema
} from "../../lib/service-catalog.mjs";
import styles from "./catalog.module.css";

const copy = {
  fr: {
    actions: "Devis et questions sur ce service",
    faq: "Questions fréquentes",
    name: "Français", locale: "fr_CA", language: "Langue de la page",
    intro: "Sécurité événementielle, chantiers, hôpitaux, entreprises, commerces et réponse aux alarmes chez GlobeSecure.",
    headline: "Votre sécurité.", emphasis: "Notre métier.",
    description: "Découvrez les six services présentés sur globesecure.ca et choisissez le dispositif adapté à vos besoins.",
    more: "En savoir plus", scope: "Une approche adaptée", heading: "Des dispositifs conçus pour vos enjeux.",
    project: "Votre projet", discuss: "Parlons de vos besoins.",
    prompt: "Décrivez le type de lieu, les horaires et les activités à couvrir. Gardez les codes d’accès et les renseignements confidentiels hors de votre demande.",
    contact: "Nous joindre", quote: "Demander une soumission"
  },
  en: {
    actions: "Quotes and questions about this service",
    faq: "Frequently asked questions",
    name: "English", locale: "en_CA", language: "Page language",
    intro: "Explore GlobeSecure security services for events, construction sites, hospitals, businesses and stores, as well as alarm response.",
    headline: "Your security.", emphasis: "Our work.",
    description: "Explore six services and find the right fit for your site, team or event.",
    more: "Explore service", scope: "Our approach", heading: "How we protect your site.",
    project: "Your project", discuss: "Tell us what you need.",
    prompt: "Describe the type of site, hours and activities you need to cover. Leave out access codes and confidential details.",
    contact: "Contact us (French)", quote: "Request a quote (French)"
  },
  es: {
    actions: "Presupuestos y preguntas sobre este servicio",
    faq: "Preguntas frecuentes",
    name: "Español", locale: "es_CA", language: "Idioma de la página",
    intro: "Conozca los servicios de seguridad de GlobeSecure para eventos, obras, hospitales, empresas y comercios, y la respuesta a alarmas.",
    headline: "Su seguridad.", emphasis: "Nuestro trabajo.",
    description: "Explore nuestros seis servicios y elija la protección que necesita para sus instalaciones, su equipo o su evento.",
    more: "Ver servicio", scope: "Nuestro enfoque", heading: "Cómo adaptamos la protección a sus necesidades.",
    project: "Su proyecto", discuss: "Hablemos de sus necesidades.",
    prompt: "Indique el tipo de lugar, los horarios y las actividades que desea cubrir. Omita los códigos de acceso y los datos confidenciales.",
    contact: "Contáctenos (en francés)", quote: "Solicitar un presupuesto (en francés)"
  }
};

export function pageMetadata(lang, slug) {
  const text = copy[lang];
  const service = slug === undefined ? null : serviceForSlug(lang, slug);
  if (slug !== undefined && !service) notFound();
  const paths = alternates(service?.key);
  const title = service?.label ?? catalogTitle(lang);
  const description = service?.summary ?? text.intro;
  return {
    title, description,
    alternates: { canonical: paths[lang], languages: paths },
    openGraph: {
      title, description, type: "website", siteName: "GlobeSecure",
      locale: text.locale, url: paths[lang],
      alternateLocale: languages.filter(other => other !== lang).map(other => copy[other].locale),
      ...(service && { images: [service.image] })
    }
  };
}

function Schema({ value }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineSchema(value) }} />;
}

function Navigation({ lang, service, trail }) {
  const text = copy[lang];
  return <div className={styles.toolbar}>
    <nav className={styles.trail} data-breadcrumb="true" aria-label={trail.label}>
      <ol>
        {trail.steps.map((step, index) => <li key={step.href}>
          {index === trail.steps.length - 1
            ? <span aria-current="page">{step.name}</span>
            : <Link href={step.href} hrefLang={step.lang}>{step.name}</Link>}
        </li>)}
      </ol>
    </nav>
    <nav className={styles.languages} aria-label={text.language}>
      {languages.map(other => <Link key={other} lang={other} hrefLang={other}
        aria-current={other === lang ? "page" : undefined} href={servicePath(other, service?.key)}>
        {copy[other].name}
      </Link>)}
    </nav>
  </div>;
}

function ContactLink({ lang, service }) {
  const text = copy[lang];
  return <Link href={serviceContactPath(service?.key)} hrefLang="fr" className={`button button-primary ${styles.contact}`}>
    {service ? text.quote : text.contact} <span aria-hidden="true">↗</span>
  </Link>;
}

function ServiceActions({ lang, service }) {
  const text = copy[lang];
  return <nav className={styles.actions} data-service-actions="true" aria-label={text.actions}>
    <ContactLink lang={lang} service={service} />
    {questionsFor(lang, service.key).length > 0 && <a href="#faq-title" className={styles.questions}>
      {text.faq} <span aria-hidden="true">↓</span>
    </a>}
  </nav>;
}

function Contact({ lang, service }) {
  const text = copy[lang];
  return <section className="cta"><div className="container cta-inner">
    <div>
      <span className="section-kicker">{text.project}</span>
      <h2>{text.discuss}</h2>
      <p>{text.prompt}</p>
    </div>
    <ContactLink lang={lang} service={service} />
  </div></section>;
}

function Page({ lang, service, children }) {
  const text = copy[lang];
  const navigation = serviceNavigation(lang, service?.key);
  const trail = catalogTrail(lang, service?.key);
  return <>
    <SiteHeader navigation={navigation} />
    <main id="contenu" lang={lang} tabIndex={-1} className={styles.page}>
      <Schema value={trail.schema} />
      <section className={styles.hero}>
        <div className="container">
          <Navigation lang={lang} service={service} trail={trail} />
          <span className="section-kicker">GlobeSecure / {service ? service.number + " · 06" : trail.steps.at(-1).name}</span>
          <h1>{service ? service.label : <>{text.headline}<br /><em>{text.emphasis}</em></>}</h1>
          <p>{service ? service.summary : text.description}</p>
          {service && <ServiceActions lang={lang} service={service} />}
          <Link href={guidePath(lang) + (service ? "#service-" + service.number : "")}
            hrefLang={lang} className={styles.guideLink}>
            {guideCopy(lang).open} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>
      {children}
      <Contact lang={lang} service={service} />
    </main>
    <SiteFooter navigation={navigation} />
  </>;
}

export function ServiceIndex({ lang }) {
  const collection = catalogCollection(lang);
  return <Page lang={lang}>
    <Schema value={collection} />
    <section className={styles.catalog} aria-label={collection.name}>
      <ServiceComparison key={lang} lang={lang} copy={comparisonCopy[lang]} options={comparisonOptions(lang)} />
      <div className={`container ${styles.grid}`}>
        {catalog(lang).map(service => <Link key={service.key} className={styles.card}
          href={servicePath(lang, service.key)}>
          <span className={styles.cardImage}>
            <Image src={service.image} alt="" fill loading="lazy"
              sizes="(max-width: 610px) calc(100vw - 40px), (max-width: 800px) calc(50vw - 32px), (max-width: 950px) calc(50vw - 45px), (max-width: 1294px) calc(33.34vw - 38px), 394px" />
          </span>
          <div>
            <span className="service-number">{service.number} / 06</span>
            <h2>{service.label}</h2>
            <p>{service.summary}</p>
            <span className="service-more">{copy[lang].more}<span aria-hidden="true">↗</span></span>
          </div>
        </Link>)}
      </div>
    </section>
  </Page>;
}

function ServiceQuestions({ lang, service }) {
  const entries = questionsFor(lang, service.key);
  if (!entries.length) return null;
  return <section className={styles.faq} aria-labelledby="faq-title">
    <div className={`container ${styles.columns}`}>
      <h2 id="faq-title" tabIndex={-1}>{copy[lang].faq}</h2>
      <div>
        {entries.map(({ question, answer }) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </div>
    <Schema value={faqSchema(lang, service)} />
  </section>;
}

export function ServiceDetail({ lang, slug }) {
  const service = serviceForSlug(lang, slug);
  if (!service) notFound();
  const text = copy[lang];
  return <Page lang={lang} service={service}>
    <Schema value={serviceSchema(lang, service)} />
    <section className={styles.detail}>
      <div className={`container ${styles.columns}`}>
        <div>
          <span className="section-kicker">{text.scope}</span>
          <h2>{text.heading}</h2>
          <p>{service.detail}</p>
          <ul>{service.points.map((point, index) => <li key={point}>
            <span aria-hidden="true">0{index + 1}</span>{point}
          </li>)}</ul>
          <a className={styles.guideLink} href="#quote-draft">{quoteHelp[lang].title} <span aria-hidden="true">↓</span></a>
        </div>
        <div className={styles.detailImage}>
          <Image src={service.image} alt="" fill loading="lazy"
            sizes="(max-width: 800px) calc(100vw - 38px), (max-width: 950px) calc(100vw - 64px), (max-width: 1294px) calc(46.5vw - 32px), 570px" />
        </div>
      </div>
    </section>
    <ServiceQuestions lang={lang} service={service} />
    <QuoteDraft key={lang + "-" + service.key} plan={quotePlan(lang, service.key)} copy={quoteHelp[lang]} />
  </Page>;
}
