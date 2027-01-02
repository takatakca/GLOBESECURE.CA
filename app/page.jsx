import Link from "next/link";
import Image from "next/image";
import { services } from "../lib/services.mjs";
import { serviceNavigation } from "../lib/service-catalog.mjs";

const values = [
  { name: "Écoute", description: "Nous travaillons étroitement avec chaque client pour élaborer des solutions de sécurité adaptées à ses besoins opérationnels." },
  { name: "Professionnalisme", description: "Nous respectons des normes éthiques strictes et appliquons les meilleures pratiques de sécurité à l'aide d'outils et de procédures modernes." },
  { name: "Intégrité", description: "Nous agissons avec honnêteté, transparence et responsabilité dans chaque contrat et chaque mandat." },
  { name: "Précision", description: "Nous privilégions la ponctualité, la discipline et l'excellence opérationnelle dans chaque affectation." }
];
const whyChoose = [
  { title: "Équipe professionnelle", text: "Des agents de sécurité formés, avec une formation continue." },
  { title: "Communication directe", text: "Un accès direct à la direction pour faciliter les échanges." },
  { title: "25+ ans d'expérience", text: "Une expertise combinée de plus de 25 ans, telle que présentée par l'agence." },
  { title: "Service personnalisé", text: "Des solutions adaptées à vos besoins et à la réalité du terrain." },
  { title: "Réponse rapide", text: "Une prise en charge attentive des demandes et des situations urgentes." },
  { title: "Sélection rigoureuse", text: "Des agents sélectionnés soigneusement en fonction des mandats." }
];

function Wordmark() {
  return <Link href="/" className="brand" aria-label="GlobeSecure, accueil"><Image className="brand-logo" src="/original-site/logo.jpeg" alt="" width={42} height={42} /><span>GLOBE<span className="brand-accent">SECURE</span><small>SÉCURITÉ PRIVÉE · QUÉBEC</small></span></Link>;
}
export function SiteHeader({ navigation = serviceNavigation() }) {
  return <header className="header"><div className="container header-inner"><Wordmark />
    <nav className="desktop-nav" aria-label="Navigation principale"><Link href="/#apropos">À propos</Link><Link href={navigation.index} hrefLang={navigation.lang}>Services</Link><Link href="/#valeurs">Valeurs</Link><Link href="/carrieres">Carrières</Link><Link href="/contact">Contact</Link><Link href="/portail">Portails</Link></nav>
    <div className="header-actions"><Link className="button button-small button-outline" href={navigation.quote} hrefLang="fr">Obtenir une soumission <span aria-hidden="true">↗</span></Link></div>
    <details className="mobile-menu"><summary aria-label="Ouvrir le menu">☰</summary><nav aria-label="Navigation mobile"><Link href="/#apropos">À propos</Link><Link href={navigation.index} hrefLang={navigation.lang}>Services</Link><Link href="/#valeurs">Valeurs</Link><Link href="/carrieres">Carrières</Link><Link href="/contact">Contact</Link><Link href="/portail">Portails</Link><Link href={navigation.quote} hrefLang="fr">Soumission</Link></nav></details>
  </div></header>;
}
export function SiteFooter({ navigation = serviceNavigation() }) {
  return <footer className="footer"><div className="container footer-top"><div><Wordmark /><p>Services de sécurité privée pour événements, chantiers, établissements de santé, entreprises et commerces au Québec.</p><p>Siège social : 7405B Rue Vérité, Montréal, Québec.</p></div><nav aria-label="Liens de bas de page"><Link href={navigation.index} hrefLang={navigation.lang}>Nos services</Link><Link href="/carrieres">Carrières</Link><Link href="/contact">Contact</Link><Link href={navigation.quote} hrefLang="fr">Soumission</Link><Link href="/portail">Portails</Link><Link href="/confidentialite">Confidentialité</Link></nav></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} GlobeSecure. Tous droits réservés.</span><span>Montréal · Québec</span></div></footer>;
}
function Arrow() { return <span aria-hidden="true">↗</span>; }
export default function HomePage() {
  return <><SiteHeader /><main id="contenu">
    <section className="hero" aria-labelledby="hero-title"><div className="hero-grid" aria-hidden="true" /><div className="container hero-inner"><div className="hero-copy"><div className="eyebrow"><span className="signal" /> SERVICES PROFESSIONNELS DE SÉCURITÉ</div><h1 id="hero-title">GLOBESECURE <em>Votre expert en sécurité au Québec.</em></h1><p>Nous proposons des services professionnels de surveillance et de protection pour les événements, les établissements de santé, les entreprises et les chantiers. Nos agents allient formation, technologie et stratégies éprouvées.</p><div className="hero-actions"><Link href="/soumission" className="button button-primary">Obtenir une soumission <Arrow /></Link><Link href="/services" className="text-link">Découvrir nos services <span aria-hidden="true">↓</span></Link></div><div className="hero-proof"><span className="line" /><span>ÉVÉNEMENTS</span><span>·</span><span>HÔPITAUX</span><span>·</span><span>CHANTIERS</span><span>·</span><span>COMMERCES</span></div></div>
      <div className="hero-visual source-hero" aria-label="Illustration GlobeSecure provenant du site d'origine"><Image className="source-hero-image" src="/original-site/globe2.jpeg" alt="Visuel de l'agence GlobeSecure"
        fill loading="eager" fetchPriority="high"
        sizes="(max-width: 588px) calc(100vw - 38px), (max-width: 800px) 550px, (max-width: 1294px) calc(48.5vw - 53px), 575px" /><div className="visual-top"><span>GLOBESECURE / QUÉBEC</span><span>01 — 06</span></div><div className="visual-bottom"><span className="visual-dot" /> ÉCOUTE <b>·</b> INTÉGRITÉ <b>·</b> RIGUEUR</div></div></div></section>
    <section id="apropos" className="section about-source"><div className="container about-grid"><div><span className="section-kicker">01 / QUI NOUS SOMMES</span><h2>Votre partenaire pour tous vos besoins de <em>surveillance et de sécurité.</em></h2><p>Globe Secure a été créée avec une mission claire : offrir des services de sécurité de qualité au Québec grâce à une technologie moderne, une formation professionnelle et des solutions centrées sur le client.</p><p>Nous améliorons continuellement nos opérations, formons nos agents et appliquons les pratiques du secteur pour protéger les personnes, les biens et les opérations avec précision et fiabilité.</p><p>L'agence intervient notamment lors d'événements ainsi que dans les hôpitaux, immeubles commerciaux, chantiers et entreprises.</p></div><div className="about-image"><Image src="/original-site/globe1.jpeg" alt="Présentation visuelle de GlobeSecure" fill loading="lazy"
        sizes="(max-width: 800px) calc(100vw - 38px), (max-width: 1050px) calc(42.75vw - 27px), (max-width: 1294px) calc(40.5vw - 26px), 499px" /><div className="about-image-caption"><strong>25+</strong><span>années d'expertise combinée annoncées par GlobeSecure</span></div></div></div></section>
    <section id="valeurs" className="section source-values"><div className="container"><span className="section-kicker">02 / NOTRE MISSION ET NOS VALEURS</span><div className="section-heading"><h2>Protéger avec <em>discernement.</em></h2><p>Notre mission est d'offrir des services de sécurité de qualité au Québec en alliant technologies avancées et bonnes pratiques du secteur pour protéger les entreprises, institutions, organisations et événements.</p></div><div className="values-grid">{values.map((item,index)=><article key={item.name}><span>0{index+1}</span><h3>{item.name}</h3><p>{item.description}</p></article>)}</div></div></section>
    <section id="expertise" className="section expertise"><div className="container"><div className="section-heading"><div><span className="section-kicker">03 / NOS SERVICES</span><h2>Six expertises.<br /><em>Votre sécurité.</em></h2></div><p>Une offre de sécurité professionnelle adaptée aux besoins de votre établissement, de vos équipes et de vos événements.</p></div><div className="services-grid">{services.map((service) => <Link key={service.slug} className="service-card" href={"/services/" + service.slug}><span className="service-number">{service.number} / 06</span><span className="service-picture">
        <Image src={service.image} alt="" fill loading="lazy"
          sizes="(max-width: 540px) calc(100vw - 88px), (max-width: 800px) calc(50vw - 75px), (max-width: 1050px) calc(50vw - 88px), (max-width: 1294px) calc(25vw - 76px), 248px" />
      </span><h3>{service.label}</h3><p>{service.summary}</p><span className="service-more">Découvrir le service <Arrow /></span></Link>)}</div><div className="section-bottom-link"><Link className="button button-outline" href="/services">Voir les six services <Arrow /></Link></div></div></section>
    <section className="statement"><div className="container statement-inner"><span className="section-kicker">NOTRE CONVICTION</span><p>Une bonne sécurité ne se remarque pas seulement lorsqu'un incident survient. <strong>Elle se construit chaque jour, dans chaque détail.</strong></p></div></section>
    <section id="approche" className="section approach"><div className="container"><span className="section-kicker">04 / POURQUOI GLOBESECURE</span><h2>Un partenaire qui comprend <em>vos besoins.</em></h2><div className="reasons-grid">{whyChoose.map((item,index)=><article key={item.title}><span>0{index+1}</span><h3>{item.title}</h3><p>{item.text}</p></article>)}</div></div></section>
    <section className="careers-band"><div className="container careers-band-inner"><div><span className="section-kicker">REJOIGNEZ NOTRE ÉQUIPE</span><h2>La protection des personnes vous tient à cœur ? <em>À nous aussi.</em></h2><p>Une équipe qui valorise la discipline, le professionnalisme et l'engagement envers la sécurité.</p></div><Link className="button button-outline" href="/carrieres">Découvrir les carrières <Arrow /></Link></div></section>
    <section className="cta"><div className="container cta-inner"><div><span className="section-kicker">PARLONS DE VOTRE SÉCURITÉ</span><h2>Une solution adaptée<br />commence par <em>une conversation.</em></h2><p>Siège social : 7405B Rue Vérité, Montréal, QC. Bureau : lundi au vendredi, de 8 h à 18 h, selon les renseignements publiés sur le site actuel.</p></div><Link href="/contact" className="button button-primary">Nous joindre <Arrow /></Link></div></section>
  </main><SiteFooter /></>;
}
