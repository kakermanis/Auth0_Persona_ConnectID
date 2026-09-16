"use client";

/**
 * storefront/components/AccountDropdown.tsx
 *
 * Account/login dropdown (Slice 1.5, Bug 2 fix): shows different options
 * based on login state.
 *   - If NOT logged in: "Sign in" (links to /auth/login)
 *   - If logged in: "Profile" and "Logout" options
 *
 * Uses a <details>/<summary> element for simplicity and JS-optional
 * accessibility, with click-outside behavior to close.
 *
 * Server component receives the session state and passes it as a prop.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserIcon } from "./icons";

export function AccountDropdown({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (detailsRef.current && !detailsRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("click", handleClickOutside);
      return () => document.removeEventListener("click", handleClickOutside);
    }
  }, [isOpen]);

  return (
    <details
      ref={detailsRef}
      open={isOpen}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
      className="relative inline-block"
    >
      <summary
        className="p-2 rounded hover:opacity-70 transition-opacity cursor-pointer list-none"
        aria-label={isLoggedIn ? "Account menu" : "Sign in"}
      >
        <UserIcon className="w-5 h-5" />
      </summary>
      <div className="absolute right-0 mt-1 w-40 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded shadow-lg z-50">
        <nav className="flex flex-col">
          {isLoggedIn ? (
            <>
              <Link
                href="/profile"
                className="px-4 py-2 text-sm hover:bg-[var(--bg-primary)] first:rounded-t last:rounded-b"
              >
                Profile
              </Link>
              <Link
                href="/auth/logout"
                className="px-4 py-2 text-sm hover:bg-[var(--bg-primary)] first:rounded-t last:rounded-b"
              >
                Logout
              </Link>
            </>
          ) : (
            <Link
              href={`/auth/login?returnTo=${encodeURIComponent(pathname)}`}
              className="px-4 py-2 text-sm hover:bg-[var(--bg-primary)] first:rounded-t last:rounded-b"
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </details>
  );
}
