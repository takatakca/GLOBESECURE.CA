import { validReportPage } from "./report-page.mjs";
import { reportFilterMode } from "./report-period.mjs";

async function read({ term, from, to, path }, signal, request) {
  const after = path.at(-1);
  const url = "/api/client/reports" + (after ? "?after=" + encodeURIComponent(after) : "");
  const headers = term ? { "X-Report-Title": encodeURIComponent(term) } : {};
  if (from) {
    headers["X-Report-From"] = from;
    headers["X-Report-To"] = to;
  }
  const response = await request(url, {
    headers, signal, mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store"
  });
  // Never display an upstream error body or interpret an incomplete response as an empty archive.
  if ([401, 403].includes(response.status)) return { error: "Accès aux rapports refusé." };
  if (response.status === 404 && after) return { error: "Page introuvable. Revenez à la première page." };
  if (response.status === 400) return { error: "Vérifiez les filtres de recherche et la page demandée." };
  if (response.status !== 200) return { error: "Rapports indisponibles. Réessayez." };
  if (response.headers.get("X-Report-Filters") !== reportFilterMode(term, from)) {
    return { error: "Le serveur n’a pas confirmé les filtres demandés. Réessayez." };
  }
  const page = await response.json();
  if (!validReportPage(page, path)) return { error: "Page de rapports invalide. Réessayez." };
  return { page };
}

// One deadline covers both headers and JSON. A newer search cancels the
// old one independently, even if an underlying read is slow to stop.
export async function loadReportPage(query, signal, request = fetch, clock = globalThis) {
  if (signal.aborted) return null;
  const controller = new AbortController();
  let cancel, timer;
  const interrupted = new Promise(resolve => {
    cancel = () => {
      resolve(null);
      controller.abort();
    };
    signal.addEventListener("abort", cancel, { once: true });
    timer = clock.setTimeout(() => {
      resolve({ error: "Le chargement a dépassé 15 secondes. Réessayez pour garder les mêmes filtres." });
      controller.abort();
    }, 15000);
  });
  try {
    return await Promise.race([read(query, controller.signal, request), interrupted]);
  } catch {
    return { error: "Impossible de charger les rapports. Réessayez." };
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}
