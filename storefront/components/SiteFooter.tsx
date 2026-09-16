"use client";

/**
 * storefront/components/SiteFooter.tsx
 *
 * Site-wide footer (Slice 1.5, docs/buildPlan.md requirement #8): shows
 * the light/dark footer branding image, swapped per active theme, same
 * mechanism as the header logo (see useTheme.ts).
 */
import Image from "next/image";
import { useTheme } from "./useTheme";

export function SiteFooter() {
  const theme = useTheme();
  const footerSrc = theme === "dark" ? "/branding/footer-dark.jpeg" : "/branding/footer-light.jpeg";

  return (
    <footer className="mt-auto border-t border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="relative w-full h-32 sm:h-40">
        <Image
          src={footerSrc}
          alt="Kitsune Kollectables"
          fill
          className="object-cover"
          sizes="100vw"
        />
      </div>
      <p className="text-center text-xs text-[var(--text-secondary)] py-3">
        &copy; {new Date().getFullYear()} Kitsune Kollectables. All items are mock/demo products.
      </p>
    </footer>
  );
}
