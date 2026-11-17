/**
 * POST /api/demo-reset
 *
 * DEMO ONLY (never production). Clears the LOGGED-IN user's own age
 * verification record(s) in Auth0 app_metadata so the owner can re-run
 * verification quickly. Body is exactly { target: "16" | "18" | "all" };
 * the user comes only from the session (requireUserId), never from the
 * request. On success the client is sent to a fresh login so the callback
 * builds a brand-new session (the session cookie caches the old claims).
 * Management API access lives in lib/demoReset/managementClient.ts.
 * The [debug] lines are for live troubleshooting; remove before production.
 */
import { NextResponse } from "next/server";
import { requireUserId, UnauthenticatedError } from "@/lib/auth/session";
import {
  clearVerifications,
  ManagementNotConfiguredError,
  ManagementRateLimitedError,
  readManagementConfig,
} from "@/lib/demoReset/managementClient";
import { parseResetTarget } from "@/lib/demoReset/removeLevels";

const HEADERS = { "Cache-Control": "no-store" };
const REDIRECT_TO = "/auth/login?returnTo=%2F";

function reply(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status, headers: HEADERS });
}

function originIsForeign(request: Request): boolean {
  const origin = request.headers.get("origin");
  const base = process.env.APP_BASE_URL;
  if (origin === null || !base) {
    return false;
  }
  try {
    return origin !== new URL(base).origin;
  } catch {
    return true;
  }
}

function isJson(request: Request): boolean {
  const type = request.headers.get("content-type") ?? "";
  return type.toLowerCase().startsWith("application/json");
}

async function readTarget(request: Request) {
  try {
    const body = await request.json();
    return parseResetTarget(body?.target);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  console.log("[debug] api/demo-reset: request");
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      console.log("[debug] api/demo-reset: 401 unauthenticated");
      return new NextResponse(null, { status: 401, headers: HEADERS });
    }
    console.log(`[debug] api/demo-reset: 500 session error=${error instanceof Error ? error.name : "unknown"}`);
    return reply(500, "failed");
  }

  if (originIsForeign(request)) {
    console.log("[debug] api/demo-reset: 403 foreign origin");
    return reply(403, "forbidden");
  }
  if (!isJson(request)) {
    console.log("[debug] api/demo-reset: 415 not json");
    return reply(415, "unsupported_media_type");
  }
  const target = await readTarget(request);
  if (target === null) {
    console.log("[debug] api/demo-reset: 400 invalid target");
    return reply(400, "invalid_target");
  }
  console.log(`[debug] api/demo-reset: target=${target}`);

  if (readManagementConfig() === null) {
    console.log("[debug] api/demo-reset: 503 management credentials not configured");
    return reply(503, "not_configured");
  }

  try {
    const { removed } = await clearVerifications(userId, target);
    console.log(`[debug] api/demo-reset: 200 target=${target} redirect=${REDIRECT_TO}`);
    return NextResponse.json({ ok: true, target, removed, redirectTo: REDIRECT_TO }, { status: 200, headers: HEADERS });
  } catch (error) {
    if (error instanceof ManagementRateLimitedError) {
      console.log("[debug] api/demo-reset: 429 rate limited");
      return reply(429, "rate_limited");
    }
    if (error instanceof ManagementNotConfiguredError) {
      return reply(503, "not_configured");
    }
    console.log(`[debug] api/demo-reset: 502 error=${error instanceof Error ? error.name : "unknown"}`);
    return reply(502, "failed");
  }
}
