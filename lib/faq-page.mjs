export function faqPage(lang, url, entries) {
  return {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang, url,
    mainEntity: entries.map(({ question, answer }) => ({
      "@type": "Question", name: question,
      acceptedAnswer: { "@type": "Answer", text: answer }
    }))
  };
}
