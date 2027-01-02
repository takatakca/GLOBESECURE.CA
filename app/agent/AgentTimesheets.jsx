"use client";
import { useEffect, useState } from "react";
import { agentTimesheetPeriod, timesheetEntries, timesheetPeriod } from "../../lib/timesheets.mjs";

const formatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC"
});
const date = value => formatter.format(new Date(value));
const status = { unreviewed: "À vérifier", approved: "Approuvé", revoked: "Approbation retirée" };

export default function AgentTimesheets() {
  const [initial] = useState(() => agentTimesheetPeriod());
  const [start, setStart] = useState(initial.startDay);
  const [end, setEnd] = useState(initial.endDay);
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState(null);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let current = true;
    async function load() {
      const params = new URLSearchParams({ start: query.startDay, end: query.endDay });
      const response = await fetch("/api/agent/timesheets?" + params, {
        cache: "no-store", credentials: "same-origin", signal: controller.signal
      });
      if (response.status === 422) {
        if (current) setResult({ query, error: "Plus de 500 quarts. Réduisez la période pour consulter tous les résultats." });
        return;
      }
      if (!response.ok) throw new Error();
      const entries = timesheetEntries(await response.json(), query, 500);
      if (!entries) throw new Error();
      if (current) setResult({ query, entries });
    }
    load().catch(() => {
      if (current) setResult({ query, error: "Historique indisponible ou incomplet. Réessayez la consultation." });
    }).finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function edit(setValue, value) {
    setValue(value);
    setQuery(null);
    setResult(null);
    setInvalid(false);
  }

  function show(period) {
    setResult(null);
    setInvalid(!period);
    setQuery(period);
    if (period) {
      setStart(period.startDay);
      setEnd(period.endDay);
    }
  }

  // An edit or a repeat request for the same dates invalidates the previous response.
  const visible = query && result?.query === query ? result : null;
  const loading = !!query && !visible;
  const error = invalid ? "Vérifiez la période. Le maximum est de 93 jours UTC." : visible?.error;
  return <section className="assignment-panel">
    <span className="section-kicker">HISTORIQUE DE POINTAGE</span><h2>Mes heures enregistrées</h2>
    <p className="muted">Seuls vos quarts terminés sont affichés. La date de début en UTC détermine la période,
      limitée à 93 jours et 500 quarts. Ces durées ne constituent pas des heures de paie validées.</p>
    <form className="assignment-form" onSubmit={event => {
      event.preventDefault();
      if (!loading) show(start && end ? timesheetPeriod(start, end) : null);
    }}>
      <label>Du (UTC)<input type="date" required value={start} onChange={event => edit(setStart, event.target.value)} /></label>
      <label>Au (UTC)<input type="date" required value={end} onChange={event => edit(setEnd, event.target.value)} /></label>
      <button type="submit" className="button button-primary" disabled={loading}>
        {loading ? "Consultation…" : visible ? "Actualiser mes heures" : "Afficher mes heures"}
      </button>
      <button type="button" className="button button-outline" onClick={() => show(agentTimesheetPeriod())}>
        30 derniers jours
      </button>
    </form>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!error && <p role="status">{loading ? "Chargement des pointages…" : !visible
      ? "Affichez vos heures pour la période choisie."
      : !visible.entries.length ? "Aucun quart terminé dans cette période."
      : "Quarts terminés du " + start + " au " + end + " inclus en UTC (" + visible.entries.length + ")."}</p>}
    {!!visible?.entries?.length && <div className="data-table-wrap">
      <table className="data-table">
        <caption>Mes pointages du {start} au {end} inclus</caption>
        <thead><tr><th>Début (UTC)</th><th>Fin (UTC)</th><th>Heures enregistrées</th><th>Vérification</th></tr></thead>
        <tbody>{visible.entries.map(row => <tr key={row.id}>
          <td>{date(row.started_at)}</td><td>{date(row.stopped_at)}</td>
          <td>{row.hours.toFixed(2)} h</td><td>{status[row.review_status]}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
