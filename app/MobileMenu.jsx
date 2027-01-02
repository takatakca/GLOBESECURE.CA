"use client";
import { useEffect, useRef } from "react";
import { bindMobileMenu } from "../lib/mobile-menu.mjs";

export default function MobileMenu({ label, children }) {
  const menu = useRef(null);
  useEffect(() => bindMobileMenu(menu.current), []);
  return <details className="mobile-menu" ref={menu}>
    <summary aria-label={label}><span aria-hidden="true">☰</span></summary>
    {children}
  </details>;
}
