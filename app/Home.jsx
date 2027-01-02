import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { catalog, languages, serviceNavigation, servicePath } from "../lib/service-catalog.mjs";
import { homeCopy, homePath } from "../lib/home.mjs";
import { navigationCopy } from "../lib/navigation-copy.mjs";
import { officeAddress } from "../lib/office.mjs";
import { Arrow, OfficeData, SiteFooter, SiteHeader } from "./SiteFrame";

const names = { fr: "Français", en: "English", es: "Español" };

function LanguageLinks({ lang, label }) {
  return <nav className="home-languages" aria-label={label}>
    {languages.map(other => <Link key={other} lang={other} hrefLang={other}
      aria-current={other === lang ? "page" : undefined} href={homePath(other)}>
      {names[other]}
    </Link>)}
  </nav>;
}

function Action({ lang, label, href, outline = false }) {
  const suffix = lang === "fr" ? "" : " (" + navigationCopy(lang).french + ")";
  return <Link href={href} hrefLang="fr" className={outline ? "button button-outline" : "button button-primary"}>
    <span>{label}{suffix}</span> <Arrow />
  </Link>;
}

function Heading({ parts, split = false }) {
  return <h2>{parts[0].trim()}{split ? <br /> : " "}<em>{parts[1]}</em></h2>;
}

function Principles({ items, className }) {
  return <div className={className}>{items.map(([title, description], index) =>
    <article key={title}><span>0{index + 1}</span><h3>{title}</h3><p>{description}</p></article>
  )}</div>;
}

function Hero({ navigation, copy }) {
  const { lang, index, quote } = navigation;
  return <section className="hero" aria-labelledby="hero-title">
    <div className="hero-grid" aria-hidden="true" />
    <div className="container hero-inner">
      <div className="hero-copy">
        <LanguageLinks lang={lang} label={copy.language} />
        <div className="eyebrow"><span className="signal" />{copy.eyebrow}</div>
        <h1 id="hero-title">GLOBESECURE <em>{copy.headline}</em></h1>
        <p>{copy.lead}</p>
        <div className="hero-actions">
          <Action lang={lang} href={quote} label={navigationCopy(lang).quote} />
          <Link href={index} hrefLang={lang} className="text-link">{copy.explore} <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="hero-proof"><span className="line" />
          {copy.sectors.map((sector, i) => <Fragment key={sector}>
            {i > 0 && <span aria-hidden="true">·</span>}<span>{sector}</span>
          </Fragment>)}
        </div>
      </div>
      <div className="hero-visual source-hero">
        <Image className="source-hero-image" src="/original-site/globe2.jpeg" alt={copy.heroAlt}
          fill loading="eager" fetchPriority="high"
          sizes="(max-width: 588px) calc(100vw - 38px), (max-width: 800px) 550px, (max-width: 1294px) calc(48.5vw - 53px), 575px" />
        <div className="visual-top"><span>GLOBESECURE / QUÉBEC</span><span>01 — 06</span></div>
        <div className="visual-bottom"><span className="visual-dot" /> {copy.visualValues.join(" · ")}</div>
      </div>
    </div>
  </section>;
}

function Expertise({ lang, copy }) {
  return <section id="expertise" className="section expertise"><div className="container">
    <div className="section-heading">
      <div><span className="section-kicker">{copy.servicesKicker}</span><Heading parts={copy.servicesHeading} split /></div>
      <p>{copy.servicesIntro}</p>
    </div>
    <div className="services-grid">{catalog(lang).map(service =>
      <Link key={service.key} className="service-card" href={servicePath(lang, service.key)} hrefLang={lang}>
        <span className="service-number">{service.number} / 06</span>
        <span className="service-picture">
          <Image src={service.image} alt="" fill loading="lazy"
            sizes="(max-width: 540px) calc(100vw - 88px), (max-width: 800px) calc(50vw - 75px), (max-width: 1050px) calc(50vw - 88px), (max-width: 1294px) calc(25vw - 76px), 248px" />
        </span>
        <h3>{service.label}</h3><p>{service.summary}</p>
        <span className="service-more">{copy.serviceLink} <Arrow /></span>
      </Link>
    )}</div>
    <div className="section-bottom-link">
      <Link className="button button-outline" href={servicePath(lang)} hrefLang={lang}>{copy.allServices} <Arrow /></Link>
    </div>
  </div></section>;
}

export default function Home({ lang }) {
  const navigation = serviceNavigation(lang);
  const copy = homeCopy(lang);
  return <>
    <SiteHeader navigation={navigation} />
    <main id="contenu" className="homepage" lang={lang} tabIndex={-1}>
      <Hero navigation={navigation} copy={copy} />
      <section id="apropos" className="section about-source"><div className="container about-grid">
        <div>
          <span className="section-kicker">{copy.aboutKicker}</span>
          <Heading parts={copy.aboutHeading} />
          {copy.about.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        </div>
        <div className="about-image">
          <Image src="/original-site/globe1.jpeg" alt={copy.aboutAlt} fill loading="lazy"
            sizes="(max-width: 800px) calc(100vw - 38px), (max-width: 1050px) calc(42.75vw - 27px), (max-width: 1294px) calc(40.5vw - 26px), 499px" />
          <div className="about-image-caption"><strong>25+</strong><span>{copy.experience}</span></div>
        </div>
      </div></section>
      <section id="valeurs" className="section source-values"><div className="container">
        <span className="section-kicker">{copy.valuesKicker}</span>
        <div className="section-heading"><Heading parts={copy.valuesHeading} /><p>{copy.mission}</p></div>
        <Principles items={copy.values} className="values-grid" />
      </div></section>
      <Expertise lang={lang} copy={copy} />
      <section className="statement"><div className="container statement-inner">
        <span className="section-kicker">{copy.beliefKicker}</span>
        <p>{copy.belief[0].trim()} <strong>{copy.belief[1]}</strong></p>
      </div></section>
      <section id="approche" className="section approach"><div className="container">
        <span className="section-kicker">{copy.approachKicker}</span>
        <Heading parts={copy.approachHeading} />
        <Principles items={copy.reasons} className="reasons-grid" />
      </div></section>
      <section className="careers-band"><div className="container careers-band-inner">
        <div><span className="section-kicker">{copy.careersKicker}</span>
          <Heading parts={copy.careersHeading} /><p>{copy.careersText}</p>
        </div>
        <Action lang={lang} href="/carrieres" label={copy.careersLink} outline />
      </div></section>
      <section className="cta"><div className="container cta-inner">
        <div><span className="section-kicker">{copy.contactKicker}</span>
          <Heading parts={copy.contactHeading} />
          <p id="bureau" tabIndex={-1}>{navigationCopy(lang).office} · <span lang="fr">{officeAddress(true)}.</span> {copy.hours}</p>
          <OfficeData />
        </div>
        <Action lang={lang} href="/contact" label={copy.contactLink} />
      </div></section>
    </main>
    <SiteFooter navigation={navigation} />
  </>;
}
