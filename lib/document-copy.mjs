// Only these top-level route segments opt out of the site's French default.
export function documentCopy(segment) {
  if (segment === "en") return { lang: "en", skip: "Skip to main content" };
  if (segment === "es") return { lang: "es", skip: "Saltar al contenido principal" };
  return { lang: "fr", skip: "Aller au contenu" };
}
