import { serviceSitemap, siteBase } from "../lib/service-catalog.mjs";
import { homeSitemap } from "../lib/home.mjs";
import { guideSitemap } from "../lib/montreal-guide.mjs";
import { practicalPages } from "../lib/public-index.mjs";
export default function sitemap() {
  const pages = practicalPages.map(({ path }) => ({
    url: new URL(path, siteBase).href, changeFrequency: "monthly", priority: 0.6
  }));
  return [...homeSitemap(), ...pages, ...serviceSitemap(), ...guideSitemap()];
}
