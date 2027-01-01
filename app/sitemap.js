import { serviceSitemap, siteBase } from "../lib/service-catalog.mjs";
export default function sitemap() {
  const pages = ["/", "/carrieres", "/contact", "/soumission", "/confidentialite"].map(path => ({
    url: new URL(path, siteBase).href, changeFrequency: "monthly", priority: path === "/" ? 1 : 0.6
  }));
  return [...pages, ...serviceSitemap()];
}
