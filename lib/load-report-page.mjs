import { matchesReportDocument, validReportIndex, validReportPath, validReportTitle } from "./report-page.mjs";
import { matchesReportSelection, reportFilterMode, validReportPeriod } from "./report-period.mjs";

function privateRead(request, url, headers, signal) {
  return request(url, {
    method: "GET", headers, signal, mode: "same-origin", credentials: "same-origin",
    redirect: "error", cache: "no-store"
  });
}

function json(response) {
  return !response.redirected && response.status === 200 &&
    !response.headers.has("content-range") &&
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}

const denied = Object.freeze({ accessDenied: true, error: "Accès aux rapports refusé." });

async function readIndex(query, signal, request) {
  const { term, from, to, path } = query ?? {};
  if (typeof term !== "string" || term.length > 280 || term !== term.trim().normalize("NFC") ||
      /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(term) || [...term].length > 140 ||
      ((from !== "" || to !== "") && !validReportPeriod(from, to)) || !validReportPath(path)) {
    return { error: "Vérifiez les filtres de recherche et la page demandée." };
  }
  const after = path.at(-1);
  const url = "/api/client/reports/index" + (after ? "?after=" + encodeURIComponent(after) : "");
  const headers = term ? { "X-Report-Title": encodeURIComponent(term) } : {};
  if (from) {
    headers["X-Report-From"] = from;
    headers["X-Report-To"] = to;
  }
  const response = await privateRead(request, url, headers, signal);
  if (signal.aborted) return null;
  // Never display an upstream error body or interpret an incomplete response as an empty archive.
  if ([401, 403].includes(response.status)) return denied;
  if (response.status === 404 && after) return { error: "Page introuvable. Revenez à la première page." };
  if (response.status === 400) return { error: "Vérifiez les filtres de recherche et la page demandée." };
  if (!json(response)) return { error: "Rapports indisponibles. Réessayez." };
  if (response.headers.get("X-Report-Filters") !== reportFilterMode(term, from)) {
    return { error: "Le serveur n’a pas confirmé les filtres demandés. Réessayez." };
  }
  const page = await response.json();
  if (signal.aborted) return null;
  if (!validReportIndex(page, path) || !matchesReportSelection(page.reports, query)) {
    return { error: "Page de rapports invalide. Réessayez." };
  }
  return { page };
}

async function readDocument(selected, signal, request) {
  const stale = { error: "Rapport indisponible ou modifié. Actualisez la liste des titres." };
  if (!validReportTitle(selected)) return stale;
  const response = await privateRead(request, "/api/client/reports/document", { "X-Report-Id": selected.id }, signal);
  if (signal.aborted) return null;
  if ([401, 403].includes(response.status)) return denied;
  if (response.status === 404) return stale;
  if (!json(response)) return { error: "Lecture du rapport impossible. Réessayez." };
  const data = await response.json();
  if (signal.aborted) return null;
  return matchesReportDocument(data, selected) ? { body: data.report.body } : stale;
}

export function loadReportPage(query, signal, request = fetch, clock = globalThis) {
  return boundedRead(active => readIndex(query, active, request), signal, clock);
}

export function loadReportDocument(selected, signal, request = fetch, clock = globalThis) {
  return boundedRead(active => readDocument(selected, active, request), signal, clock);
}

// One deadline covers both headers and JSON. A newer search cancels the
// old one independently, even if an underlying read is slow to stop.
async function boundedRead(read, signal, clock) {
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
    const result = await Promise.race([read(controller.signal), interrupted]);
    return signal.aborted ? null : result;
  } catch {
    return { error: "Impossible de charger les rapports. Réessayez." };
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}
