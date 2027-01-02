import Link from "next/link";
import Image from "next/image";
import MobileMenu from "./MobileMenu";
import { homePath } from "../lib/home.mjs";
import { serviceNavigation, siteBase } from "../lib/service-catalog.mjs";
import { inlineSchema } from "../lib/service-hierarchy.mjs";
import { officeAddress, officeSchema } from "../lib/office.mjs";
import { navigationCopy } from "../lib/navigation-copy.mjs";

function FrenchMarker() {
  return <span className="locale-mark" aria-hidden="true">FR</span>;
}

// Only pages displaying the office address AND weekday hours include this block.
export function OfficeData() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineSchema(officeSchema(siteBase)) }} />;
}

function Wordmark({ lang, copy }) {
  return <Link href={homePath(lang)} hrefLang={lang} className="brand" aria-label={copy.home}>
    <Image className="brand-logo" src="/original-site/logo.jpeg" alt="" width={42} height={42} />
    <span>GLOBE<span className="brand-accent">SECURE</span>
      <small>{copy.brand}</small>
    </span>
  </Link>;
}

// Keep the source label in the visitor's language. The destination remains French.
function FrenchLink({ lang, label, href, action = false }) {
  const translated = lang !== "fr";
  const name = translated ? label + " (" + navigationCopy(lang).french + ")" : undefined;
  return <Link href={href} hrefLang="fr" aria-label={name}
    className={action ? "button button-small button-outline" : undefined}>
    <span>{label}{translated && <FrenchMarker />}</span>
    {action && <Arrow />}
  </Link>;
}

function PrimaryLinks({ navigation, copy, mobile = false }) {
  const { lang, index, quote } = navigation;
  return <nav className={mobile ? undefined : "desktop-nav"} aria-label={mobile ? copy.mobile : copy.primary}>
    <Link href={homePath(lang) + "#apropos"} hrefLang={lang}>{copy.about}</Link>
    <Link href={index} hrefLang={lang}>{copy.services}</Link>
    <Link href={homePath(lang) + "#valeurs"} hrefLang={lang}>{copy.values}</Link>
    <FrenchLink lang={lang} href="/carrieres" label={copy.careers} />
    <FrenchLink lang={lang} href="/contact" label={copy.contact} />
    <FrenchLink lang={lang} href="/portail" label={copy.portals} />
    {mobile && <FrenchLink lang={lang} href={quote} label={copy.shortQuote} />}
  </nav>;
}

export function SiteHeader({ navigation = serviceNavigation() }) {
  const { lang, quote } = navigation;
  const copy = navigationCopy(lang);
  return <header className="header" lang={lang}><div className="container header-inner">
    <Wordmark lang={lang} copy={copy} />
    <PrimaryLinks navigation={navigation} copy={copy} />
    <div className="header-actions"><FrenchLink lang={lang} href={quote} label={copy.quote} action /></div>
    <MobileMenu label={copy.menu}><PrimaryLinks navigation={navigation} copy={copy} mobile /></MobileMenu>
  </div></header>;
}

export function SiteFooter({ navigation = serviceNavigation() }) {
  const { lang, index, quote } = navigation;
  const copy = navigationCopy(lang);
  return <footer className="footer" lang={lang}>
    <div className="container footer-top">
      <div>
        <Wordmark lang={lang} copy={copy} />
        <p>{copy.summary}</p>
        <p>{copy.office} · <span lang="fr">{officeAddress()}.</span></p>
      </div>
      <nav aria-label={copy.footer}>
        <Link href={index} hrefLang={lang}>{copy.allServices}</Link>
        <FrenchLink lang={lang} href="/carrieres" label={copy.careers} />
        <FrenchLink lang={lang} href="/contact" label={copy.contact} />
        <FrenchLink lang={lang} href={quote} label={copy.shortQuote} />
        <FrenchLink lang={lang} href="/portail" label={copy.portals} />
        <FrenchLink lang={lang} href="/confidentialite" label={copy.privacy} />
      </nav>
    </div>
    <div className="container footer-bottom">
      <span>© {new Date().getFullYear()} GlobeSecure. {copy.rights}</span>
      <span lang="fr">Montréal · Québec</span>
    </div>
  </footer>;
}
export function Arrow() { return <span aria-hidden="true">↗</span>; }
