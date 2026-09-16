"use client";

/**
 * storefront/components/ThemeToggle.tsx
 *
 * Client component: toggles the site's light/dark theme by flipping the
 * `data-theme` attribute on <html> and persisting the choice to
 * localStorage under the "theme" key. This is the Next.js App Router
 * adaptation of docs/styles/kinsune_theme_switcher.js's
 * `toggleTheme(themeName)` function — same attribute/storage-key
 * convention, wired to React state + an icon button instead of the
 * original's bare global function.
 *
 * Positioned in the header between the Cart icon and the Account/Login
 * icon, per Slice 1.5 requirement #3 (docs/buildPlan.md).
 */
import { useLayoutEffect } from "react";
import { MoonIcon, SunIcon } from "./icons";
import { useTheme, type Theme } from "./useTheme";

export function ThemeToggle() {
  // Mirrors whatever ThemeScript.tsx already set on <html> before hydration
  // (see that file and useTheme.ts) — this control never has to guess a
  // default or visually "flip" once JS loads.
  const theme = useTheme();

  // Re-apply the theme after React clears it on dev remounts. This is a no-op
  // in production (per Next.js hydration docs "Re-applying attributes in
  // development" section).
  useLayoutEffect(() => {
    const stored = localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") {
      document.documentElement.setAttribute("data-theme", stored);
      document.documentElement.style.colorScheme = stored;
    }
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    // Add transition class to animate the theme change
    document.documentElement.classList.add("theme-transitioning");
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
    // Remove transition class after animation completes to avoid transitions on page load
    setTimeout(() => {
      document.documentElement.classList.remove("theme-transitioning");
    }, 300);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className="p-2 rounded hover:opacity-70 transition-opacity"
    >
      {theme === "dark" ? (
        <SunIcon className="w-5 h-5" />
      ) : (
        <MoonIcon className="w-5 h-5" />
      )}
    </button>
  );
}
