/**
 * storefront/components/SiteHeader.tsx
 *
 * Site-wide header bar (Slice 1.5, docs/buildPlan.md requirements #1-#3):
 *   - Kitsune logo (theme-swapped), linking to /catalog.
 *   - Text nav links: Shop (-> /catalog), Community (-> /community
 *     placeholder, Tier 1 doesn't exist until Slice 2), Vault (-> /vault
 *     placeholder, Tier 2 doesn't exist until Slice 3).
 *   - Icon-based Cart and Account/Login links (no text), with the theme
 *     toggle icon positioned between them.
 *
 * Hybrid server/client component: server component wraps client sub-components
 * so we can check auth state server-side for the account dropdown, while
 * ThemeToggle and LogoSwapper remain client components.
 */
import Image from "next/image";
import Link from "next/link";
import { CartIcon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
import { LogoSwapper } from "./LogoSwapper";
import { AccountDropdown } from "./AccountDropdown";
import { IdentityInspector } from "./IdentityInspector";
import { resolveUserId } from "@/lib/auth/session";

export async function SiteHeader() {
  const userId = await resolveUserId();
  const isLoggedIn = userId !== null;

  return (
    <header className="border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-5xl px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
        <Link href="/catalog" className="flex items-center gap-2 shrink-0" aria-label="Kitsune Kollectables home">
          <LogoSwapper />
          <span className="hidden sm:inline font-semibold tracking-tight">
            Kitsune Kollectables
          </span>
        </Link>

        <nav className="flex items-center gap-4 text-sm font-medium">
          <Link href="/catalog" className="hover:opacity-70">
            Shop
          </Link>
          <Link href="/community" className="hover:opacity-70">
            Community
          </Link>
          <Link href="/vault" className="hover:opacity-70">
            Vault
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          <Link href="/cart" aria-label="Cart" className="p-2 rounded hover:opacity-70 transition-opacity">
            <CartIcon className="w-5 h-5" />
          </Link>
          <ThemeToggle />
          <AccountDropdown isLoggedIn={isLoggedIn} />
          <IdentityInspector isLoggedIn={isLoggedIn} />
        </div>
      </div>
    </header>
  );
}
