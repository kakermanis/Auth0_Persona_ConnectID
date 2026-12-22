/**
 * storefront/components/ContentBadge.tsx
 *
 * The classification badge and advisory line for rated (Vault) items
 * (docs/implementation/slice3b-design-note.md Decision 5a): "R18+" and
 * "Consumer advice: <contentAdvisory>" with the stored capitalisation. The
 * advisory describes content, never audience age. Items without a rating
 * render nothing, so the badge never appears on /catalog, search or home.
 * Server-safe (no client code).
 */
import type { CatalogItem } from "@/lib/store/types";

export function ContentBadge({ item }: { item: Pick<CatalogItem, "rating" | "contentAdvisory"> }) {
  if (item.rating === undefined) {
    return null;
  }
  return (
    <div className="space-y-1">
      <span className="inline-block rounded border border-[var(--border-color)] px-2 py-0.5 text-xs font-semibold">
        {item.rating}
      </span>
      {item.contentAdvisory !== undefined && (
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Consumer advice: {item.contentAdvisory}
        </p>
      )}
    </div>
  );
}

/**
 * The cart and payment line badge: "18+" with the same advisory, from the
 * cart line's display-only snapshot. Never an eligibility check, and the
 * wording never calls a selfie result "verified". Lines without an 18+
 * label render nothing.
 */
export function CartLineBadge({
  item,
}: {
  item: { minVerification?: string; rating?: string; contentAdvisory?: string };
}) {
  if (item.minVerification !== "18plus_estimated" && item.minVerification !== "18plus_verified") {
    return null;
  }
  return (
    <div className="space-y-1">
      <span className="inline-block rounded border border-[var(--border-color)] px-2 py-0.5 text-xs font-semibold">
        18+
      </span>
      {item.contentAdvisory !== undefined && (
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Consumer advice: {item.contentAdvisory}
        </p>
      )}
    </div>
  );
}
