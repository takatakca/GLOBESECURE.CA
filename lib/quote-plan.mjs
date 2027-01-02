import { catalog } from "./service-catalog.mjs";

// Only pass one service's published topics to the client. The catalog keeps
// the same order in every language, even when the translated slug differs.
export function quotePlan(lang, key) {
  const local = catalog(lang).find(service => service.key === key);
  const source = catalog("fr").find(service => service.key === key);
  if (!local || !source || !source.points.length || local.points.length !== source.points.length) {
    throw new Error("Unknown service or incomplete translation");
  }
  return {
    lang, label: local.label, frenchLabel: source.label,
    topics: local.points.map((label, index) => ({ label, french: source.points[index] }))
  };
}

export const quoteHelp = {
  fr: {
    title: "Préparer ma demande",
    help: "Utilisez ce modèle dans le champ « Votre demande » si le formulaire est disponible. Ajoutez le type de lieu et la période souhaitée, sans noms, codes ni plans.",
    legend: "Sujets à discuter (facultatif)",
    privacy: "Vos choix restent sur cette page. Copiez vous-même le texte avant d’ouvrir le formulaire.",
    output: "Texte pour le formulaire",
    select: "Sélectionner le texte",
    selected: "Texte sélectionné. Utilisez la commande Copier de votre appareil.",
    count: "Sujets inclus"
  },
  en: {
    title: "Prepare my request",
    help: "If the French quote form is available, paste the French text into “Votre demande”. Add the type of site and the time period you need. Leave out names, codes and site plans.",
    legend: "Topics to discuss (optional)",
    privacy: "Your choices stay on this page. Copy the text yourself before opening the form.",
    meaning: "What the message says in English",
    output: "French text for the form",
    select: "Select French text",
    selected: "Text selected. Use your device’s Copy command.",
    count: "Topics included"
  },
  es: {
    title: "Preparar mi solicitud",
    help: "Si el formulario de presupuesto está disponible, pegue el texto en francés en « Votre demande ». Añada el tipo de lugar y el período deseado. Omita nombres, códigos y planos.",
    legend: "Temas a tratar (opcional)",
    privacy: "Sus selecciones se quedan en esta página. Copie el texto antes de abrir el formulario.",
    meaning: "Qué dice el mensaje en español",
    output: "Texto en francés para el formulario",
    select: "Seleccionar el texto en francés",
    selected: "Texto seleccionado. Use la opción Copiar de su dispositivo.",
    count: "Temas incluidos"
  }
};
