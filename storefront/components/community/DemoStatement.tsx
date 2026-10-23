/**
 * storefront/components/community/DemoStatement.tsx
 *
 * The exact demonstration statement required next to the reply box
 * (docs/slice2b-design-note.md, compliance condition A). One home for the
 * string.
 */
export const DEMO_STATEMENT =
  "This is a demonstration. Replies you write stay in your browser, are not saved and are not shared with anyone.";

export function DemoStatement() {
  return <p className="text-xs text-[var(--text-secondary)]">{DEMO_STATEMENT}</p>;
}
