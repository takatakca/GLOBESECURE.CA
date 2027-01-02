const labels = {
  fr: {
    home: "GlobeSecure, accueil", brand: "SÉCURITÉ PRIVÉE · QUÉBEC",
    menu: "Menu principal", primary: "Navigation principale", mobile: "Navigation mobile",
    footer: "Liens de bas de page", french: "en français",
    about: "À propos", services: "Services", allServices: "Nos services", values: "Valeurs",
    careers: "Carrières", contact: "Contact", portals: "Portails", privacy: "Confidentialité",
    quote: "Obtenir une soumission", shortQuote: "Soumission",
    summary: "Services de sécurité privée pour événements, chantiers, établissements de santé, entreprises et commerces au Québec.",
    office: "Siège social", rights: "Tous droits réservés.",
  },
  en: {
    home: "GlobeSecure, home (in French)", brand: "PRIVATE SECURITY · QUÉBEC",
    menu: "Main menu", primary: "Main navigation", mobile: "Mobile navigation",
    footer: "Footer links", french: "in French",
    about: "About us", services: "Services", allServices: "Our services", values: "Values",
    careers: "Careers", contact: "Contact", portals: "Portals", privacy: "Privacy",
    quote: "Request a quote", shortQuote: "Get a quote",
    summary: "Private security for events, construction sites, healthcare facilities, businesses and stores in Québec.",
    office: "Head office", rights: "All rights reserved.",
  },
  es: {
    home: "GlobeSecure, inicio (en francés)", brand: "SEGURIDAD PRIVADA · QUÉBEC",
    menu: "Menú principal", primary: "Navegación principal", mobile: "Navegación móvil",
    footer: "Enlaces del pie de página", french: "en francés",
    about: "Nosotros", services: "Servicios", allServices: "Nuestros servicios", values: "Valores",
    careers: "Empleo", contact: "Contacto", portals: "Portales", privacy: "Privacidad",
    quote: "Pedir presupuesto", shortQuote: "Presupuesto",
    summary: "Seguridad privada para eventos, obras, centros de salud, empresas y comercios en Québec.",
    office: "Sede central", rights: "Todos los derechos reservados.",
  },
};

export function navigationCopy(lang = "fr") {
  if (typeof lang !== "string" || !Object.hasOwn(labels, lang)) throw new Error("Unknown navigation language");
  return labels[lang];
}
