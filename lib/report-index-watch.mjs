import { loadReportPage } from "./load-report-page.mjs";
import { watchVisibleRead } from "./visible-read.mjs";

// One watcher owns exactly one applied search and page. A refusal ends
// that lifetime, including visibility-triggered reads, until a user action
// creates a new watcher. An obsolete reader cannot retire a newer page.
export function watchReportIndex(query, publish, { doc, win, request, clock } = {}) {
  const stop = watchVisibleRead(signal => loadReportPage(query, signal, request, clock), snapshot => {
    if (!snapshot) return publish(null);
    const { signal, value } = snapshot;
    function denyAccess() {
      if (signal.aborted) return;
      stop();
      publish({ accessDenied: true, error: "Accès aux rapports refusé. Réessayez pour vérifier votre accès." });
    }
    if (value?.accessDenied) return denyAccess();
    if (!value?.page) return publish({ signal, error: value?.error ?? "Liste des rapports indisponible. Réessayez." });
    publish({ signal, page: value.page, denyAccess });
  }, { doc, win });
  return stop;
}
