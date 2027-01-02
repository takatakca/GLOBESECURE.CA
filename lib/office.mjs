// Shared with the office text on the homepages and Montréal guides.
// These are office hours, independent of any on-site service schedule.
const streetAddress = "7405B Rue Vérité";
const addressLocality = "Montréal";
const addressRegion = "QC";
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export function officeAddress(short = false) {
  return [streetAddress, addressLocality, short ? addressRegion : "Québec"].join(", ");
}

export function officeIdentity(base) {
  const origin = new URL(base).origin;
  return {
    "@id": new URL("/#bureau", origin).href,
    name: "GlobeSecure",
    url: new URL("/", origin).href,
  };
}

export function officeSchema(base) {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    ...officeIdentity(base),
    address: {
      "@type": "PostalAddress",
      streetAddress, addressLocality, addressRegion, addressCountry: "CA",
    },
    openingHoursSpecification: [{
      "@type": "OpeningHoursSpecification",
      dayOfWeek: weekdays.map(day => "https://schema.org/" + day),
      opens: "08:00",
      closes: "18:00",
    }],
  };
}
