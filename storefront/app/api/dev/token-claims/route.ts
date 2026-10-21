/**
 * GET /api/dev/token-claims
 *
 * TEMPORARY dev troubleshooting route: remove before production. Returns
 * 404 unless NODE_ENV is "development". Shows what the page guard sees in
 * the audience token, as an allowlist ONLY: aud, scope, iat, exp,
 * expires_in_s and the osa/* claims. Never the token, header, signature,
 * refresh token, sub or any other claim. The token read is the same cache
 * read the page makes (no refresh).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "@/lib/auth0";
import { decodeJwtPayloadUnverified, resolveUserId } from "@/lib/auth/session";
import { tokenOptionsFor } from "@/lib/auth/gatedRefresh";
import { resolveGateConfig, type Threshold } from "@/lib/auth/verificationConfig";

const OSA_PREFIX = "https://claims.kitsunekollective.demo/osa/";

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return new NextResponse(null, { status: 404 });
  }

  const userId = await resolveUserId();
  if (userId === null) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const gate = request.nextUrl.searchParams.get("gate") ?? "16plus";
  if (gate !== "16plus" && gate !== "18plus") {
    return NextResponse.json({ error: "unknown_gate" }, { status: 400 });
  }
  const threshold: Threshold = gate;
  const resolved = resolveGateConfig(threshold, { VAULT_MIN_LEVEL: process.env.VAULT_MIN_LEVEL });
  if (!resolved.ok) {
    return NextResponse.json({ error: "gate_config_error" }, { status: 500 });
  }

  console.log(`[debug] dev-token-claims: gate=${gate}`);
  let payload: Record<string, unknown> | null = null;
  try {
    const { token } = await auth0.getAccessToken(tokenOptionsFor(resolved.config));
    payload = decodeJwtPayloadUnverified(token);
  } catch (error) {
    console.log(`[debug] dev-token-claims: getAccessToken failed error=${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "token_unavailable" }, { status: 502 });
  }
  if (payload === null) {
    return NextResponse.json({ error: "token_unavailable" }, { status: 502 });
  }

  const body: Record<string, unknown> = {
    aud: payload.aud,
    scope: payload.scope,
    iat: payload.iat,
    exp: payload.exp,
  };
  if (typeof payload.exp === "number") {
    body.expires_in_s = payload.exp - Math.floor(Date.now() / 1000);
  }
  for (const key of Object.keys(payload)) {
    if (key.startsWith(OSA_PREFIX)) {
      body[key] = payload[key];
    }
  }
  return NextResponse.json(body);
}
