/**
 * storefront/components/ThemeScript.tsx
 *
 * Inline, blocking <script> rendered in <head> that sets the
 * `data-theme` attribute on <html> before first paint, so there is no
 * flash-of-wrong-theme on load. This is the one piece of the theme system
 * that must run outside React's hydration lifecycle — everything else
 * (toggling, persistence) lives in the client component ThemeToggle.tsx.
 *
 * Storage key and attribute name/values ("theme" / data-theme="dark") are
 * kept consistent with docs/styles/kinsune_theme_switcher.js's original
 * approach (localStorage.setItem('theme', ...),
 * document.documentElement.setAttribute('data-theme', ...)) — adapted here
 * to also fall back to the OS `prefers-color-scheme` when the user hasn't
 * chosen a theme yet, since a Next.js app can't rely on a server-rendered
 * `@media (prefers-color-scheme: dark)` block alone once a user override
 * exists.
 */
const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem('theme');
    var theme = stored === 'light' || stored === 'dark'
      ? stored
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.style.colorScheme = 'light';
  }
})();
`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />;
}
