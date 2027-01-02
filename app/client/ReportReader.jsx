"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { publicationLabel, reportTarget } from "../../lib/report-reader.mjs";
import styles from "./report-reader.module.css";

function ReportRow({ item, index, expanded, select, move }) {
  const trigger = useRef(null);
  const title = useId();
  const panel = useId();

  // Closing a long preceding report can move the new trigger out of view.
  useLayoutEffect(() => {
    if (expanded) trigger.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [expanded]);

  function close() {
    select(null);
    trigger.current?.focus();
  }

  return <li onKeyDown={event => {
    if (expanded && event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
      event.preventDefault();
      close();
    }
  }}>
    <h3>
      <button type="button" className={styles.trigger} id={title} ref={trigger}
        aria-expanded={expanded} aria-controls={panel} onKeyDown={event => move(event, index)}
        onClick={() => expanded ? close() : select(item)}>
        <time dateTime={item.published_at}>{publicationLabel(item.published_at)}</time>
        <bdi>{item.title}</bdi>
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
    </h3>
    <div id={panel} role="region" aria-labelledby={title} hidden={!expanded} className={styles.panel}>
      {expanded && <>
        <p dir="auto">{item.body}</p>
        <button type="button" className="button button-outline button-small" onClick={close}>
          Fermer le rapport
        </button>
      </>}
    </div>
  </li>;
}

// A new search, page or refresh unmounts the reader while the next page
// loads. No report text or selection is copied to the URL or storage.
export default function ReportReader({ reports }) {
  const list = useRef(null);
  const [selected, select] = useState(null);
  function move(event, index) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.nativeEvent.isComposing) return;
    const target = reportTarget(event.key, index, reports.length);
    if (target === null) return;
    event.preventDefault();
    list.current.querySelectorAll("h3 > button")[target]?.focus();
  }
  return <>
    <p className={styles.hint}>Ouvrez un titre pour lire le rapport. Les dates et heures de publication sont celles de Montréal.</p>
    <ol className={styles.list} ref={list} aria-label="Rapports de cette page">
      {reports.map((item, index) => <ReportRow key={item.id} item={item} index={index}
        expanded={selected === item} select={select} move={move} />)}
    </ol>
  </>;
}
