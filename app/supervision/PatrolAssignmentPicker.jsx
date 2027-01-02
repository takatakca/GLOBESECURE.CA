"use client";

import { useEffect, useId, useState } from "react";
import { validPatrolAssignments } from "../../lib/patrol-assignments.mjs";
import { validPatrolResponse } from "../../lib/patrol-response.mjs";

const time = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", month: "short", day: "numeric", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
});

function sameSlot(a, b) {
  return a && b && a.id === b.id && a.revision === b.revision &&
    a.agent_sub === b.agent_sub && a.title === b.title &&
    a.site_id === b.site_id && a.site_name === b.site_name &&
    a.starts_at === b.starts_at && a.ends_at === b.ends_at;
}

export function usePatrolAssignments(revision) {
  const [path, setPath] = useState([]);
  const [result, setResult] = useState(null);
  const [selected, select] = useState(null);

  useEffect(() => {
    let request;
    let deadline;
    const params = new URLSearchParams({ view: "assignments" });
    if (path.length) params.set("after", path.at(-1));
    function stop() {
      window.clearTimeout(deadline);
      request?.abort();
      request = null;
    }
    function unavailable() {
      setResult({ path, revision, error: true });
      select(null);
    }
    async function load() {
      stop();
      if (document.hidden) {
        setResult(null);
        return;
      }
      const controller = new AbortController();
      request = controller;
      deadline = window.setTimeout(() => { stop(); unavailable(); }, 15000);
      try {
        const response = await fetch("/api/supervision/patrol?" + params, {
          cache: "no-store", mode: "same-origin", credentials: "same-origin",
          redirect: "error", signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!validPatrolResponse(response)) throw new Error();
        const page = await response.json();
        if (controller.signal.aborted) return;
        if (!validPatrolAssignments(page, path)) throw new Error();
        setResult({ path, revision, page });
        select(previous => page.assignments.find(slot => sameSlot(slot, previous)) ?? null);
      } catch {
        if (!controller.signal.aborted) unavailable();
      } finally {
        if (request === controller) {
          window.clearTimeout(deadline);
          request = null;
        }
      }
    }
    load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      stop();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [path, revision]);

  // Never reuse a choice from another page, site, shift or refresh.
  const active = result?.path === path && result.revision === revision ? result : null;
  const page = active?.page;
  const current = page?.assignments.find(slot => sameSlot(slot, selected)) ?? null;
  function move(next) {
    select(null);
    setPath(next);
  }
  return { path, page, current, select, move, selectionKey: selected?.id ?? "", error: active?.error };
}

export default function PatrolAssignmentPicker({ picker, busy }) {
  const hint = useId();
  const { page, path, current, select, move, error } = picker;
  const slots = page?.assignments ?? [];
  const loading = !page && !error;
  const prompt = error ? "Liste indisponible" : loading ? "Chargement des quarts…"
    : slots.length ? "Choisir le quart" : "Aucun quart avec un point actif";
  return <div>
    <label>Affectation *
      <select required name="assignmentId" value={current?.id ?? ""} disabled={busy}
        aria-busy={loading} aria-describedby={hint}
        onChange={event => select(slots.find(slot => slot.id === event.target.value) ?? null)}>
        <option value="">{prompt}</option>
        {slots.map(slot => <option key={slot.id} value={slot.id}>
          {slot.site_name} · {slot.title} · {slot.agent_sub} · {time.format(new Date(slot.starts_at))}
        </option>)}
      </select>
    </label>
    <small id={hint} role="status" className="muted">
      {page ? "Page " + (path.length + 1) + " · " + slots.length +
        (slots.length === 1 ? " quart" : " quarts") + " · Heure de Montréal" : prompt}
    </small>
    {error && <p role="alert" className="form-error">La liste des quarts a changé ou est indisponible.</p>}
    {(error || path.length > 0 || page?.next_after) && <div role="group" aria-label="Pages des quarts">
      {error && <button type="button" className="button button-outline button-small"
        disabled={busy} onClick={() => move([...path])}>Réessayer</button>}
      {path.length > 0 && <button type="button" className="button button-outline button-small"
        disabled={busy} onClick={() => move([])}>Début</button>}
      <button type="button" className="button button-outline button-small"
        disabled={busy || !path.length} onClick={() => move(path.slice(0, -1))}>Page précédente</button>
      <button type="button" className="button button-outline button-small"
        disabled={busy || !page?.next_after} onClick={() => move([...path, page.next_after])}>Page suivante</button>
    </div>}
  </div>;
}
