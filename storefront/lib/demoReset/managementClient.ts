/**
 * storefront/lib/demoReset/managementClient.ts
 *
 * DEMO ONLY, and the single documented exception to the "no Management API
 * in the website" boundary (lib/auth/designBoundary.test.ts; see
 * docs/implementation/slice2a-design-note.md). Used solely by POST /api/demo-reset so the
 * owner can clear the LOGGED-IN user's own verification metadata and re-run
 * age verification. Plain fetch, no SDK. Credentials come from server-only
 * env (AUTH0_MGMT_CLIENT_ID / AUTH0_MGMT_CLIENT_SECRET) and are never logged
 * or returned. Logs carry outcomes and counts only: no sub, osa values,
 * inquiry ids, tokens or upstream bodies. The [debug] lines are for live
 * troubleshooting; remove before production.
 */
import { buildPatch, type ResetTarget } from "@/lib/demoReset/removeLevels";

export class ManagementNotConfiguredError extends Error {
  constructor() {
    super("Management API credentials are not configured.");
    this.name = "ManagementNotConfiguredError";
  }
}

export class ManagementRateLimitedError extends Error {
  constructor() {
    super("Management API rate limit reached.");
    this.name = "ManagementRateLimitedError";
  }
}

export class ManagementRequestError extends Error {
  status: number;
  constructor(step: string, status: number) {
    super(`Management API ${step} failed.`);
    this.name = "ManagementRequestError";
    this.status = status;
  }
}

interface ManagementConfig {
  domain: string;
  clientId: string;
  clientSecret: string;
}

export function readManagementConfig(): ManagementConfig | null {
  const domain = process.env.AUTH0_DOMAIN;
  const clientId = process.env.AUTH0_MGMT_CLIENT_ID;
  const clientSecret = process.env.AUTH0_MGMT_CLIENT_SECRET;
  if (!domain || !clientId || !clientSecret) {
    return null;
  }
  return { domain, clientId, clientSecret };
}

const EXPIRY_MARGIN_MS = 60_000;
let cachedToken: { token: string; expiresAtMs: number } | null = null;

export function resetManagementTokenCache(): void {
  cachedToken = null;
}

function failOnStatus(step: string, response: Response): void {
  console.log(`[debug] demoReset.mgmt: ${step} status=${response.status}`);
  if (response.status === 429) {
    throw new ManagementRateLimitedError();
  }
  if (!response.ok) {
    throw new ManagementRequestError(step, response.status);
  }
}

async function getManagementToken(config: ManagementConfig): Promise<string> {
  if (cachedToken !== null && Date.now() < cachedToken.expiresAtMs) {
    console.log("[debug] demoReset.mgmt: token cache hit");
    return cachedToken.token;
  }
  console.log("[debug] demoReset.mgmt: token cache miss, requesting token");
  const response = await fetch(`https://${config.domain}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      audience: `https://${config.domain}/api/v2/`,
    }),
  });
  failOnStatus("token", response);
  const body = await response.json();
  if (typeof body.access_token !== "string" || typeof body.expires_in !== "number") {
    throw new ManagementRequestError("token", response.status);
  }
  cachedToken = { token: body.access_token, expiresAtMs: Date.now() + body.expires_in * 1000 - EXPIRY_MARGIN_MS };
  return body.access_token;
}

async function readCurrentOsa(config: ManagementConfig, token: string, userUrl: string): Promise<unknown> {
  const response = await fetch(`${userUrl}?fields=app_metadata&include_fields=true`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  failOnStatus("get-user", response);
  const body = await response.json();
  const osa = body?.app_metadata?.osa;
  const count = Array.isArray(osa?.verifications) ? osa.verifications.length : 0;
  console.log(`[debug] demoReset.mgmt: current record count=${count}`);
  return osa;
}

/**
 * Clears the target threshold(s) from the given user's app_metadata.osa.
 * Idempotent: nothing to remove means no PATCH. Returns how many
 * verification records were removed (null for "all", which is not counted).
 */
export async function clearVerifications(userId: string, target: ResetTarget): Promise<{ removed: number | null }> {
  const config = readManagementConfig();
  if (config === null) {
    throw new ManagementNotConfiguredError();
  }
  const token = await getManagementToken(config);
  const userUrl = `https://${config.domain}/api/v2/users/${encodeURIComponent(userId)}`;

  let currentOsa: unknown = undefined;
  if (target !== "all") {
    currentOsa = await readCurrentOsa(config, token, userUrl);
  }

  const plan = buildPatch(target, currentOsa);
  if (plan.patch === null) {
    console.log("[debug] demoReset.mgmt: nothing to remove, PATCH skipped");
    return { removed: plan.removed };
  }
  const response = await fetch(userUrl, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(plan.patch),
  });
  failOnStatus("patch-user", response);
  console.log(`[debug] demoReset.mgmt: PATCH ok removed=${plan.removed === null ? "all" : plan.removed}`);
  return { removed: plan.removed };
}
