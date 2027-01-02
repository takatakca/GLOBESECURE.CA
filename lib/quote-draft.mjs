function message(lang, label, topics) {
  const [intro, subjects, question] = {
    fr: [
      `Bonjour, je souhaite obtenir une soumission pour le service « ${label} ».`,
      "J’aimerais discuter des points suivants.",
      "Quels renseignements vous faut-il pour confirmer vos disponibilités et préparer une offre ?"
    ],
    en: [
      `Hello, I would like a quote for “${label}”.`,
      "I would like to discuss the following topics.",
      "What information do you need to confirm availability and prepare a quote?"
    ],
    es: [
      `Hola, quisiera solicitar un presupuesto para el servicio «${label}».`,
      "Quisiera tratar los siguientes temas.",
      "¿Qué datos necesitan para confirmar la disponibilidad y preparar un presupuesto?"
    ]
  }[lang];
  const paragraphs = [intro];
  if (topics.length) paragraphs.push([subjects, ...topics.map(topic => "- " + topic)].join("\n"));
  paragraphs.push(question);
  return paragraphs.join("\n\n");
}

// The only input from the visitor is a set of indexes into the current
// service. Generate both versions in catalog order, regardless of click order.
export function quoteDraft(plan, selected) {
  if (!Array.isArray(selected) || selected.length > plan.topics.length) return null;
  const choices = new Set();
  for (const index of selected) {
    if (!Number.isInteger(index) || index < 0 || index >= plan.topics.length || choices.has(index)) return null;
    choices.add(index);
  }
  const topics = plan.topics.filter((_, index) => choices.has(index));
  return {
    french: message("fr", plan.frenchLabel, topics.map(topic => topic.french)),
    local: message(plan.lang, plan.label, topics.map(topic => topic.label))
  };
}
