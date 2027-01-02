import { faqPage } from "./faq-page.mjs";
import { guideCopy, guidePath } from "./montreal-guide.mjs";
import { siteBase } from "./service-catalog.mjs";

export const guideFaqTitle = {
  fr: "Questions sur votre demande à Montréal",
  en: "Questions about your Montréal request",
  es: "Preguntas sobre su solicitud en Montréal"
};

const topics = [
  {
    fr: ["Mon commerce et mes bureaux partagent une entrée. Quel service choisir ?",
      "Choisissez le service qui correspond au besoin principal. Pour les deux espaces, indiquez qui utilise l’entrée et à quelles heures les flux se croisent. Décrivez les groupes de personnes sans donner de noms."],
    en: ["My store and offices share an entrance. Which service should I choose?",
      "Choose the service that covers your main need. For both spaces, describe who uses the entrance and when the groups overlap. Describe groups of people without naming individuals."],
    es: ["Mi tienda y mis oficinas comparten una entrada. ¿Qué servicio elijo?",
      "Elija el servicio que responda a su necesidad principal. Indique qué grupos usan la entrada para acceder a cada espacio y a qué horas coinciden. Omita los nombres de las personas."]
  },
  {
    includeOfficeHours: true,
    fr: ["Les heures du bureau de Montréal déterminent-elles les heures de présence sur place ?",
      "Indiquez séparément les plages souhaitées sur place, y compris la nuit et la fin de semaine. GlobeSecure doit confirmer la disponibilité pour votre mandat."],
    en: ["Do Montréal office hours determine when staff can be on site?",
      "List the hours you need on site separately, including nights and weekends. GlobeSecure must confirm availability for your assignment."],
    es: ["¿El horario de la oficina de Montréal determina las horas de servicio en el lugar?",
      "Indique por separado las franjas horarias que necesita, incluidas las noches y los fines de semana. GlobeSecure debe confirmar la disponibilidad para su servicio."]
  },
  {
    fr: ["Comment compter un renfort pendant une partie de la soirée ?",
      "Si deux personnes sont présentes de 18 h à 22 h, inscrivez une période de quatre heures pour deux personnes. Ajoutez un deuxième horaire pour la personne qui les rejoint de 20 h à 22 h. Le total est de 2 × 4 + 1 × 2 = 10 heures de présence."],
    en: ["How do I count extra staff for part of an evening?",
      "For two people working from 6 to 10 p.m., enter one four-hour period for two people. Add a second schedule for the person who joins them from 8 to 10 p.m. The total is 2 × 4 + 1 × 2 = 10 staff hours."],
    es: ["¿Cómo cuento un refuerzo durante parte de la tarde?",
      "Si dos personas trabajan de 18 a 22 h, indique un período de cuatro horas para dos personas. Añada otro horario para la persona que se incorpora de 20 a 22 h. El total es de 2 × 4 + 1 × 2 = 10 horas de presencia."]
  },
  {
    fr: ["Que reçoit le formulaire quand j’ouvre le lien de soumission ?",
      "Le lien indique seulement le type de service. Les cases cochées et le calcul des heures restent sur cette page. Si le formulaire est disponible, résumez les horaires utiles dans votre message et laissez de côté les codes d’accès et les plans."],
    en: ["What goes to the form when I open a quote link?",
      "The link carries only the service type. Your checklist and hours calculation stay on this page. If the French form is available, summarize the hours you need in your message and leave out access codes and site plans."],
    es: ["¿Qué datos pasan al formulario al abrir el enlace de presupuesto?",
      "El enlace solo indica el tipo de servicio. Las casillas marcadas y el cálculo de horas se quedan en esta página. Si el formulario en francés está disponible, resuma los horarios en el mensaje y omita los códigos de acceso y los planos."]
  }
];

export function guideQuestions(lang) {
  const { hours } = guideCopy(lang);
  return topics.map(topic => {
    const [question, answer] = topic[lang];
    return { question, answer: topic.includeOfficeHours ? hours + " " + answer : answer };
  });
}

export function guideFaqSchema(lang, base = siteBase) {
  return faqPage(lang, new URL(guidePath(lang), base).href, guideQuestions(lang));
}
