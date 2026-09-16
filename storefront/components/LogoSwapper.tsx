"use client";

/**
 * storefront/components/LogoSwapper.tsx
 *
 * Client component that swaps the logo based on theme.
 * Extracted so SiteHeader can be a server component.
 */
import Image from "next/image";
import { useTheme } from "./useTheme";

export function LogoSwapper() {
  const theme = useTheme();
  const logoSrc = theme === "dark" ? "/branding/logo-dark.jpeg" : "/branding/logo-light.jpeg";

  return (
    <Image
      src={logoSrc}
      alt="Kitsune Kollectables"
      width={36}
      height={36}
      className="rounded-full object-cover w-9 h-9"
      priority
      suppressHydrationWarning
    />
  );
}
