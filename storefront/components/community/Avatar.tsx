/**
 * storefront/components/community/Avatar.tsx
 *
 * A CSS-only initials circle (docs/implementation/slice2b-design-note.md Decision 2): no
 * avatar files. Server-safe (no client code).
 */
import { initialsOf } from "@/lib/community/replyThread";

export function Avatar({ name }: { name: string }) {
  return (
    <span
      data-avatar="true"
      aria-hidden="true"
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-primary)] text-sm font-semibold text-[var(--text-primary)]"
    >
      {initialsOf(name)}
    </span>
  );
}
