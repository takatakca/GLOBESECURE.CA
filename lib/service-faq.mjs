import { languages, servicePath, siteBase } from "./service-catalog.mjs";

// Keep the three versions of each question together. The service scope is
// limited to the public inventory, with the privacy notice for intake advice.
const topics = {
  evenementiel: [
    {
      fr: ["Comment gérer les arrivées à un événement ?", "Le contrôle des accès aide à vérifier les entrées. La gestion des foules aide à organiser les déplacements lorsque plusieurs groupes arrivent en même temps."],
      en: ["How can we manage arrivals at an event?", "Access control helps check entry. Crowd management helps people move through the venue when several groups arrive at once."],
      es: ["¿Cómo se gestionan las llegadas a un evento?", "El control de accesos permite verificar la entrada. La gestión de multitudes facilita el desplazamiento de las personas cuando llegan varios grupos a la vez."]
    },
    {
      fr: ["Que préciser pour une réception privée ?", "Indiquez le type de réception, la date, les heures et le nombre approximatif de personnes. Si vous souhaitez une protection VIP, précisez le besoin sans nommer vos invités."],
      en: ["What should I share about a private reception?", "Include the type of event, date, hours and approximate attendance. If you need VIP protection, describe the need without naming guests."],
      es: ["¿Qué datos conviene indicar para una recepción privada?", "Indique el tipo de evento, la fecha, el horario y el número aproximado de asistentes. Si requiere protección VIP, describa la necesidad sin identificar a los invitados."]
    }
  ],
  chantiers: [
    {
      fr: ["La surveillance peut-elle couvrir les nuits et les fins de semaine ?", "La surveillance de chantier est proposée 24 h sur 24 et 7 jours sur 7. Indiquez les plages horaires souhaitées pour confirmer la couverture du mandat."],
      en: ["Can monitoring cover nights and weekends?", "Construction site monitoring is offered around the clock, seven days a week. Include the hours you need so coverage can be confirmed for your project."],
      es: ["¿La vigilancia puede cubrir noches y fines de semana?", "Se ofrece vigilancia de obras las 24 horas, los siete días de la semana. Indique los horarios que necesita para confirmar la cobertura de su obra."]
    },
    {
      fr: ["Comment tenir compte des différentes phases du chantier ?", "Décrivez les phases prévues et les périodes de livraison. Précisez quand les besoins de contrôle des accès ou de protection des équipements changent, sans joindre de plans."],
      en: ["How can I account for different construction phases?", "Describe the phases and delivery periods. Explain when access control or equipment protection needs will change, without sharing site plans."],
      es: ["¿Cómo puedo tener en cuenta las fases de la obra?", "Describa las fases y los periodos de entrega. Indique cuándo cambian las necesidades de control de accesos o protección de equipos, sin adjuntar planos."]
    }
  ],
  sante: [
    {
      fr: ["Qui est concerné par la sécurité hospitalière ?", "Le mandat peut couvrir la sécurité des patients et du personnel ainsi que la gestion des visiteurs. Les priorités dépendent du fonctionnement de l’établissement."],
      en: ["Who does hospital security cover?", "The service can cover patient and staff safety as well as visitor management. Priorities depend on how the facility operates."],
      es: ["¿A quién protege la seguridad hospitalaria?", "El servicio puede cubrir la seguridad de pacientes y personal, así como la gestión de visitas. Las prioridades dependen del funcionamiento del centro."]
    },
    {
      fr: ["Comment décrire une demande sans identifier de patients ?", "Indiquez le type d’établissement, les heures de visite et le volume approximatif de visiteurs. Omettez les noms, les renseignements médicaux et les détails de cas individuels."],
      en: ["How can I describe our needs without identifying patients?", "Share the type of facility, visiting hours and approximate visitor numbers. Leave out names, medical information and individual case details."],
      es: ["¿Cómo puedo explicar la necesidad sin identificar a pacientes?", "Indique el tipo de centro, los horarios de visita y el volumen aproximado de visitantes. Omita nombres, datos médicos y detalles de casos individuales."]
    }
  ],
  entreprises: [
    {
      fr: ["Quelle différence y a-t-il entre contrôle des accès et rondes ?", "Le contrôle des accès porte sur les entrées autorisées. Les rondes permettent de surveiller différentes zones des locaux au fil du quart."],
      en: ["How does access control differ from patrols?", "Access control focuses on authorized entry. Patrols cover different parts of the premises over the course of a shift."],
      es: ["¿En qué se diferencian el control de accesos y las rondas?", "El control de accesos se centra en las entradas autorizadas. Las rondas permiten vigilar distintas zonas de las instalaciones durante el turno."]
    },
    {
      fr: ["Que préciser pour des bureaux à horaires variables ?", "Décrivez les périodes de présence du personnel et les plages de visite. Mentionnez les besoins généraux de protection des biens sans fournir de codes d’accès ni de plans."],
      en: ["What should I include for offices with changing hours?", "Describe when staff are present and when visitors arrive. Outline asset protection needs without providing access codes or floor plans."],
      es: ["¿Qué conviene indicar si los horarios de la oficina varían?", "Describa los periodos de presencia del personal y las horas de visita. Explique las necesidades de protección de bienes sin facilitar códigos de acceso ni planos."]
    }
  ],
  commerces: [
    {
      fr: ["Les rondes en magasin servent-elles uniquement à prévenir les pertes ?", "Elles contribuent aussi à la sécurité des clients dans les zones de vente et les autres espaces ouverts au public."],
      en: ["Are store patrols only for loss prevention?", "Patrols also help protect customers on the sales floor and in other areas open to the public."],
      es: ["¿Las rondas en tienda sirven solo para prevenir pérdidas?", "También contribuyen a la seguridad de los clientes en las zonas de venta y otros espacios abiertos al público."]
    },
    {
      fr: ["Comment signaler un besoin pendant les heures de pointe ?", "Précisez le type de commerce, les heures d’ouverture et les périodes les plus achalandées. Décrivez les besoins de circulation ou de surveillance sans identifier de clients."],
      en: ["How do I describe peak-hour needs?", "Include the type of store, opening hours and busiest periods. Describe customer flow or monitoring needs without identifying individual shoppers."],
      es: ["¿Cómo describo las necesidades en horas punta?", "Indique el tipo de comercio, el horario y los periodos de mayor afluencia. Describa las necesidades de circulación o vigilancia sin identificar a los clientes."]
    }
  ],
  alarmes: [
    {
      fr: ["Que comprend une intervention après une alarme ?", "Le service prévoit une évaluation de l’incident et, selon le mandat, une coordination avec les intervenants d’urgence. Les modalités sont à confirmer pour le lieu concerné."],
      en: ["What does an alarm response involve?", "The service includes assessing the incident and, depending on the agreement, coordinating with emergency responders. Confirm the arrangements for your location."],
      es: ["¿Qué incluye la respuesta a una alarma?", "El servicio incluye evaluar el incidente y, según lo acordado, coordinar la intervención con los servicios de emergencia. Confirme las condiciones para sus instalaciones."]
    },
    {
      fr: ["Puis-je utiliser la demande de soumission pour une alarme en cours ?", "Le formulaire sert à planifier un mandat. En cas de danger immédiat, contactez les services d’urgence locaux. Ne saisissez aucun code d’alarme dans le formulaire."],
      en: ["Can I use the quote form for an active alarm?", "The form is for planning a service agreement. If there is immediate danger, contact local emergency services. Keep alarm codes out of the form."],
      es: ["¿Puedo usar el formulario de presupuesto para una alarma en curso?", "El formulario sirve para planificar un servicio. En caso de peligro inmediato, contacte con los servicios de emergencia locales. No indique códigos de alarma en el formulario."]
    }
  ]
};

export function questionsFor(lang, key) {
  if (!languages.includes(lang) || typeof key !== "string" || !Object.hasOwn(topics, key)) return [];
  return topics[key].map(topic => {
    const [question, answer] = topic[lang];
    return { question, answer };
  });
}

export function faqSchema(lang, service, base = siteBase) {
  const items = questionsFor(lang, service.key);
  if (!items.length) return null;
  return {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang,
    url: new URL(servicePath(lang, service.key), base).href,
    mainEntity: items.map(({ question, answer }) => ({
      "@type": "Question", name: question,
      acceptedAnswer: { "@type": "Answer", text: answer }
    }))
  };
}
