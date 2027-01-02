export const decode = value => value.replace(/&#x27;|&#39;|&apos;/gi, "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
export const text = html => decode(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
export function attrs(tag = "") {
  return Object.fromEntries(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),
    ([, key, , value]) => [key.toLowerCase(), decode(value)]));
}
export function anchors(html) {
  return Array.from(html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi),
    ([, tag, body]) => ({ ...attrs(tag), body, text: text(body) }));
}
