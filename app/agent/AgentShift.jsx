"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CONSENT_VERSION } from "../../lib/shifts.mjs";
import { canResume, readShiftStatus, shiftActions } from "../../lib/shift-controls.mjs";
import {
  FIX_TIMEOUT, POSITION_INTERVAL, locateOnce, observePosition, positionTick, previousPositionTick
} from "../../lib/shift-tracking.mjs";
import { onAgentSuspend } from "../../lib/agent-visibility.mjs";
import { AgentAccessError, shiftRequest } from "../../lib/shift-request.mjs";
import IncidentForm from "./IncidentForm";

const isVisible = () => !document.hidden;

function deviceLocation() {
  try { return navigator.geolocation; } catch { return null; }
}

export default function AgentShift() {
  const [actions] = useState(shiftActions);
  const [status, setStatus] = useState(null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [denied, setDenied] = useState(false);
  const uncertain = needsCheck || denied;
  const [verifiedIncidentShift, setVerifiedIncidentShift] = useState(null);
  const [startConsent, setStartConsent] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [busy, setBusy] = useState("read");
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");
  const watch = useRef(null);
  const lastPoint = useRef(null);
  const waitingForFix = useRef(false);
  const active = status?.active;
  const consent = active ? active.consent_active : startConsent;

  function pause() {
    watch.current?.();
    watch.current = null;
    setTracking(false);
  }

  function denyAccess() {
    // A different request may be in progress. Leave an explicit STOP or
    // withdrawal in charge, but a late read must not restore private data.
    const continuing = actions.suspend();
    pause();
    waitingForFix.current = false;
    // Retire the form and its requests before another response can
    // publish a journal or clear a draft in the same event loop turn.
    flushSync(() => {
      setStartConsent(false);
      setLocating(false);
      setBusy(continuing);
      setVerifiedIncidentShift(null);
      setDenied(true);
      setMessage("Suivi suspendu. Vérifiez vos accès et le quart avant de reprendre.");
    });
  }

  function follow(shiftId) {
    setTracking(true);
    watch.current = observePosition({
      geolocation: deviceLocation(),
      isVisible,
      lastSentAt: previousPositionTick(lastPoint.current, shiftId),
      send(position, signal, at) {
        lastPoint.current = { shiftId, at };
        return shiftRequest("position", signal, { position, shiftId });
      },
      onFailure(error) {
        if (error instanceof AgentAccessError) return denyAccess();
        setTracking(false);
        setNeedsCheck(true);
        setMessage("Suivi suspendu. " + error.message + " Vérifiez le quart avant de reprendre.");
      }
    });
  }

  // Apply a result only while it still owns the action. A late response
  // cannot reopen a stopped shift or restart a disposed watch.
  async function run(kind, task) {
    if (!isVisible() && kind !== "stop" && kind !== "revoke") return;
    const signal = actions.begin(kind);
    if (!signal) return;
    pause();
    setBusy(kind);
    setMessage("");
    try {
      const apply = await task(signal);
      if (!actions.finish(signal)) return;
      setNeedsCheck(false);
      setBusy(null);
      apply();
    } catch (error) {
      if (!actions.finish(signal)) return;
      if (error instanceof AgentAccessError) return denyAccess();
      const unsent = kind === "start" && waitingForFix.current;
      waitingForFix.current = false;
      setBusy(null);
      setLocating(false);
      setStartConsent(false);
      setNeedsCheck(true);
      setMessage(unsent ? error.message + " Aucune position transmise. Vérifiez votre quart."
        : "État à vérifier. " + error.message);
    }
  }

  function refresh(resumeId = null) {
    run(resumeId ? "resume" : "read", async (signal) => {
      const next = readShiftStatus(await shiftRequest("shifts", signal));
      return () => {
        setStatus(next);
        setDenied(false);
        setVerifiedIncidentShift(isVisible() ? next.active?.id ?? null : null);
        setStartConsent(false);
        if (!resumeId) return;
        if (canResume(next, resumeId)) {
          setMessage("Suivi repris pour ce quart.");
          follow(resumeId);
        } else {
          setMessage("Le quart ou le consentement a changé. Le suivi reste suspendu.");
        }
      };
    });
  }

  useEffect(() => {
    function suspendPage() {
      const continuing = actions.suspend();
      pause();
      waitingForFix.current = false;
      setLocating(false);
      setStartConsent(false);
      setVerifiedIncidentShift(null);
      setBusy(continuing);
      setNeedsCheck(true);
      setMessage("Vérifiez votre quart avant de reprendre.");
    }
    // A real pagehide/freeze must remove the incident fields from the
    // cached DOM now. The initial visibility check runs inside this effect.
    let listening = false;
    const detach = onAgentSuspend(() => {
      if (listening) flushSync(suspendPage);
      else suspendPage();
    });
    listening = true;
    if (isVisible()) refresh();
    return () => {
      detach();
      actions.cancel();
      watch.current?.();
    };
  }, [actions]);

  function start() {
    if (!startConsent || active || uncertain || !status?.currentVersion) return;
    run("start", async (signal) => {
      waitingForFix.current = true;
      setLocating(true);
      const position = await locateOnce(deviceLocation(), signal, globalThis, isVisible);
      signal.throwIfAborted();
      if (!isVisible()) throw new Error("Localisation suspendue.");
      const at = positionTick();
      lastPoint.current = { shiftId: null, at };
      waitingForFix.current = false;
      setLocating(false);
      const result = await shiftRequest("shifts", signal, {
        action: "start", consent: true, consentVersion: CONSENT_VERSION, position
      });
      const next = readShiftStatus({
        active: { ...result.shift, consent_active: true }, consentVersion: CONSENT_VERSION
      });
      return () => {
        setStatus(next);
        setDenied(false);
        setVerifiedIncidentShift(isVisible() ? next.active.id : null);
        setStartConsent(false);
        setMessage("Quart commencé. Vous pouvez suspendre le suivi ou retirer votre consentement.");
        lastPoint.current = { shiftId: next.active.id, at };
        follow(next.active.id);
      };
    });
  }

  function changeConsent(value) {
    if (!active) {
      if (busy && !waitingForFix.current) return;
      if (waitingForFix.current && !value) {
        waitingForFix.current = false;
        actions.cancel();
        setBusy(null);
        setLocating(false);
        setMessage("Début de quart annulé avant la transmission de la position.");
      }
      setStartConsent(value);
      return;
    }
    if (value && (!status.currentVersion || uncertain)) return;
    run(value ? "consent" : "revoke", async (signal) => {
      await shiftRequest("consent", signal, value
        ? { action: "grant", consent: true, consentVersion: CONSENT_VERSION, shiftId: active.id }
        : { action: "revoke", shiftId: active.id });
      return () => {
        setStatus({ ...status, active: { ...active, consent_active: value } });
        setMessage(value ? "Consentement enregistré. Le suivi reste suspendu jusqu’à votre reprise."
          : "Consentement retiré. Le suivi est arrêté.");
      };
    });
  }

  function stop() {
    run("stop", async (signal) => {
      await shiftRequest("shifts", signal, active ? { action: "stop", shiftId: active.id } : { action: "stop" });
      return () => {
        lastPoint.current = null;
        setDenied(false);
        setVerifiedIncidentShift(null);
        setStatus({ active: null, currentVersion: status?.currentVersion === true });
        setStartConsent(false);
        setMessage("Quart terminé. Le suivi de position est arrêté.");
      };
    });
  }

  return <div className="shift-card">
    <div className="shift-top"><span>POINTAGE AGENT</span>
      <strong className={active ? "status-active" : "status-idle"}>
        {busy === "read" ? "CHARGEMENT" : uncertain ? "À VÉRIFIER" : active ? "QUART ACTIF" : "HORS QUART"}
      </strong>
    </div>
    {active ? <>
      <h3>{uncertain ? "Dernier quart connu" : "Quart en cours"}</h3>
      {!denied && <p>Début le {new Date(active.started_at).toLocaleString("fr-CA")}</p>}
      <p className="muted">Localisation dans cet onglet <strong>{tracking ? "active" : "suspendue"}</strong></p>
      <p className="muted">Masquer cet onglet suspend le suivi sans terminer le quart. Au retour, vérifiez le quart avant de reprendre le suivi.</p>
      <div className="shift-buttons">
        {tracking ? <button type="button" className="button button-outline" onClick={() => {
          pause();
          setMessage("Suivi suspendu dans cet onglet. Votre consentement reste enregistré.");
        }}>Suspendre ici</button> : !uncertain && <button type="button" className="button button-outline"
          disabled={!!busy || !canResume(status, active.id)} onClick={() => refresh(active.id)}>
          {busy === "resume" ? "Vérification…" : "Reprendre le suivi"}
        </button>}
        <button type="button" className="button button-primary" disabled={busy === "stop"} onClick={stop}>
          {busy === "stop" ? "Fermeture…" : "Terminer mon quart — STOP"}
        </button>
      </div>
    </> : status && !uncertain && <>
      <h3>Prêt à commencer ?</h3>
      <p className="muted">Au début du quart, votre position est transmise. Le suivi continue uniquement dans cet onglet visible, avec au moins {POSITION_INTERVAL / 1000} secondes entre les envois de cette page pour le même quart.
        La première localisation est limitée à {FIX_TIMEOUT / 1000} secondes, autorisation comprise.</p>
      <button type="button" className="button button-primary" disabled={!!busy || !startConsent || !status.currentVersion} onClick={start}>
        {locating ? "Localisation en cours…" : busy === "start" ? "Ouverture…" : "Commencer mon quart — START"}
      </button>
    </>}
    {denied && <p role="alert">Accès agent refusé. Les données du quart et les signalements sont masqués.</p>}
    {uncertain ? <div className="shift-buttons">
      {!active && <button type="button" className="button button-primary" disabled={busy === "stop"} onClick={stop}>
        {busy === "stop" ? "Fermeture…" : "Terminer mon quart s’il est actif — STOP"}
      </button>}
      <button type="button" className="button button-outline" disabled={!!busy} onClick={() => refresh()}>Vérifier mon quart</button>
      {active && <button type="button" className="button button-outline" disabled={!!busy} onClick={() => changeConsent(false)}>Retirer mon consentement</button>}
    </div> : status && <label className="shift-consent">
      <input type="checkbox" checked={consent} disabled={(!!busy && !locating) || (!status.currentVersion && !consent)}
        onChange={(event) => changeConsent(event.target.checked)} />
      <span>J’autorise la collecte de ma localisation pendant ce quart pour la coordination et le pointage.
        {active ? " Décochez pour retirer votre consentement sans terminer le quart." : " Vous pouvez décocher pendant la localisation initiale."}</span>
    </label>}
    {status && !status.currentVersion && <p role="alert">Version du consentement à vérifier. Rechargez la page avant de donner votre accord.</p>}
    <p className="shift-disclaimer">La localisation est limitée au quart actif. La conservation, les accès et la politique d’entreprise doivent être approuvés avant le lancement opérationnel.</p>
    <p role="status" className="shift-message">{busy === "consent" || busy === "revoke" ? "Mise à jour du consentement…" : message}</p>
    {active && <IncidentForm key={active.id} shiftId={active.id} disabled={uncertain || !!busy}
      verified={verifiedIncidentShift === active.id}
      onAccessDenied={denyAccess}
      onVerify={uncertain ? null : () => refresh()}
      onShiftConflict={() => {
        pause();
        setVerifiedIncidentShift(null);
        setNeedsCheck(true);
        setMessage("Le quart a changé. Suivi suspendu. Vérifiez votre quart avant tout nouveau rapport.");
      }} />}
  </div>;
}
