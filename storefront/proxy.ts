/**
 * storefront/proxy.ts
 *
 * Next.js 16 renamed the `middleware` file convention to `proxy` (same
 * mechanism, same execution point — before routes render). This mounts the
 * Auth0 Next.js SDK's auth routes: /auth/login, /auth/logout,
 * /auth/callback, /auth/profile. It does NOT allow or deny any route.
 *
 * For gated routes (lib/auth/gatedRefresh.ts) it also refreshes the
 * per-audience access token here, because a Server Component cannot write
 * cookies, so a refresh there is never persisted
 * (docs/implementation/slice2a-design-note.md Decision 2, end-to-end step 1). The result
 * is never inspected: the page guard reads the cached token and decides.
 * Failures are swallowed; the page guard then fails closed on its own.
 */

import { NextRequest } from "next/server";
import { auth0 } from "@/lib/auth0";
import { gatedRefreshFor } from "@/lib/auth/gatedRefresh";

function hasSessionCookie(request: NextRequest): boolean {
  if (request.cookies.has("__session")) {
    return true;
  }
  return request.cookies.has("__session__0");
}

export async function proxy(request: NextRequest) {
  const res = await auth0.middleware(request);

  const target = gatedRefreshFor(request.nextUrl.pathname);
  if (target === null) {
    return res;
  }
  // DEBUG trail (remove before production): outcomes only.
  if (!hasSessionCookie(request)) {
    console.log("[debug] proxy: gated path, no session cookie, skip refresh");
    return res;
  }
  if (request.headers.has("next-router-prefetch")) {
    console.log("[debug] proxy: gated path, prefetch request, skip refresh");
    return res;
  }

  try {
    console.log("[debug] proxy: gated refresh start");
    await auth0.getAccessToken(request, res, target);
    console.log("[debug] proxy: gated refresh done");
  } catch (error) {
    console.warn("gated token refresh failed", error instanceof Error ? error.name : "unknown");
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
