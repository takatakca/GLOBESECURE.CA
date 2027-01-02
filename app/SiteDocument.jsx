"use client";
import { useSelectedLayoutSegment } from "next/navigation";
import { documentCopy } from "../lib/document-copy.mjs";

// The root layout persists across navigations. Read its active child during
// render so the initial HTML and subsequent language switches use one source.
export default function SiteDocument({ children }) {
  const segment = useSelectedLayoutSegment();
  const { lang, skip } = documentCopy(segment);
  return <html lang={lang}>
    <body>
      <a className="skip-link" href="#contenu">{skip}</a>
      {children}
    </body>
  </html>;
}
