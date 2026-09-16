"use client";

/**
 * storefront/components/useTheme.ts
 *
 * Shared client-side hook for reading the current theme ("light" | "dark")
 * as set on <html data-theme="..."> by ThemeScript.tsx/ThemeToggle.tsx.
 * Used by any component that needs to swap an asset per theme (the header
 * logo, the footer image) without duplicating the same
 * MutationObserver/localStorage plumbing in each one.
 */
import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") {
    // Server render — ThemeScript.tsx has already set the real attribute
    // on <html> before hydration; this default is only ever used for the
    // very first server-rendered pass and is corrected on the client via
    // the lazy initializer below before paint.
    return "light";
  }
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "dark" ? "dark" : "light";
}

export function useTheme(): Theme {
  // Lazy initializer reads the real attribute (set synchronously by
  // ThemeScript.tsx before hydration) on first render, rather than
  // defaulting to "light" and correcting via a setState-in-effect on
  // mount.
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    // ThemeToggle.tsx sets the attribute directly (no custom event), so a
    // MutationObserver is the simplest way for other components (header
    // logo, footer image) to react to a toggle happening elsewhere on the
    // page without prop-drilling theme state through the tree.
    const observer = new MutationObserver(() => setTheme(readTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return theme;
}
