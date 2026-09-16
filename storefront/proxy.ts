/**
 * storefront/proxy.ts
 *
 * Next.js 16 renamed the `middleware` file convention to `proxy` (same
 * mechanism, same execution point — before routes render). This mounts the
 * Auth0 Next.js SDK's auth routes: /auth/login, /auth/logout,
 * /auth/callback, /auth/profile. It does NOT gate any route behind login —
 * that's storefront-engineer's call per route (e.g. checkout), consistent
 * with Slice 1b only requiring login at checkout, not site-wide.
 */

import { NextRequest } from "next/server";
import { auth0 } from "@/lib/auth0";

export async function proxy(request: NextRequest) {
  return await auth0.middleware(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
