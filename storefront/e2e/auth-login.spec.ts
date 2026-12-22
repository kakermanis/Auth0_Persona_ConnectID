/**
 * e2e/auth-login.spec.ts
 *
 * Area 4 of docs/implementation/slice1b-test-plan.md — the one part of the Slice 1b test
 * plan that requires a real browser driving the real Auth0 Universal
 * Login redirect/callback cycle against the real tenant (not mocked).
 * Everything mockable at the resolveUserId()/buildVerificationContext()
 * seam already lives in Area 5's node:test suite
 * (app/api/**\/route.test.ts) — this file intentionally does not
 * duplicate the unauthenticated-checkout-blocked / unauthenticated-cart
 * assertions those tests already cover.
 *
 * Requires storefront/.env.local (real tenant runtime config) and
 * storefront/.env.test.local (E2E_AUTH0_TEST_EMAIL/E2E_AUTH0_TEST_PASSWORD
 * for the fixture test user, connection Username-Password-Authentication)
 * — both gitignored, populated locally. Run via `npm run test:e2e`.
 *
 * Explicitly OUT OF SCOPE per the test plan and per buildPlan.md's Slice
 * 1b scope: identity-consistency-across-connections (only one Auth0
 * connection — Username-Password-Authentication — is enabled in Slice
 * 1b, so there is nothing to cross-check yet; this becomes relevant again
 * once a second connection is enabled in a later slice).
 */
import { test, expect, type Page } from "@playwright/test";

const TEST_EMAIL = process.env.E2E_AUTH0_TEST_EMAIL;
const TEST_PASSWORD = process.env.E2E_AUTH0_TEST_PASSWORD;

test.skip(
  !TEST_EMAIL || !TEST_PASSWORD,
  "E2E_AUTH0_TEST_EMAIL / E2E_AUTH0_TEST_PASSWORD not set (storefront/.env.test.local) — skipping real Auth0 login E2E test.",
);

/**
 * Drives the real Universal Login hosted page: clicks the app's sign-in
 * link, fills the fixture user's credentials on Auth0's own login form,
 * and waits for the redirect back through /auth/callback to complete.
 */
async function loginAsFixtureUser(page: Page): Promise<void> {
  await page.goto("/auth/login");

  // Universal Login's hosted login form. Field names/ids are Auth0's own
  // (New Universal Login / Lock-based Classic both use "username" for the
  // identifier field on a database connection, and "password" for the
  // password field) — not something this app controls or can restyle.
  await page.getByLabel(/email|username/i).fill(TEST_EMAIL!);
  // New Universal Login's "Show password" toggle is also exposed as a
  // labelled control, so a bare getByLabel(/password/i) matches both it
  // and the real password input — scope to the actual textbox/input role.
  await page.locator("#password").fill(TEST_PASSWORD!);
  await page.getByRole("button", { name: /continue|log in|sign in/i }).click();

  // Wait for the round trip through Auth0's /authorize -> hosted login ->
  // /auth/callback -> back to the app to fully settle.
  await page.waitForURL((url) => !url.hostname.includes("auth0.com") && !url.hostname.includes("auth0app.com"), {
    timeout: 20_000,
  });
}

async function getProfileSub(page: Page): Promise<string> {
  const res = await page.request.get("/auth/profile");
  expect(res.status()).toBe(200);
  const profile = await res.json();
  expect(typeof profile.sub).toBe("string");
  expect(profile.sub.trim()).not.toBe("");
  return profile.sub;
}

test("real Universal Login sign-in establishes a session whose resolved userId (sub) is a real, non-empty string", async ({ page }) => {
  await loginAsFixtureUser(page);
  const sub = await getProfileSub(page);
  expect(sub).toMatch(/^auth0\|/); // Username-Password-Authentication connection
});

test("a real logged-in session can successfully add to cart (proves resolveUserId() returns non-null end-to-end, not just /auth/profile)", async ({ page }) => {
  await loginAsFixtureUser(page);

  // Pick a real, known Tier-0 catalog item id from the actual
  // catalog.json (see storefront/lib/store/data/catalog.json).
  const res = await page.request.post("/api/cart", {
    data: { catalogItemId: "book-manga-flamewing-vol1", quantity: 1 },
  });
  expect(res.status()).toBe(201);

  const cartRes = await page.request.get("/api/cart");
  const cartBody = await cartRes.json();
  expect(cartBody.items.some((i: { catalogItemId: string }) => i.catalogItemId === "book-manga-flamewing-vol1")).toBe(true);
});

test("logging in a second time (fresh browser context) resolves to the same userId/sub as the first login", async ({ browser }) => {
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();
  await loginAsFixtureUser(pageA);
  const subA = await getProfileSub(pageA);
  await contextA.close();

  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await loginAsFixtureUser(pageB);
  const subB = await getProfileSub(pageB);
  await contextB.close();

  // Exact, case-sensitive match — per docs/implementation/slice1a-design-note.md's
  // "Consistent user identification across channels" decision, lib/store
  // treats this string as an opaque key; it must not be a new/different
  // identifier per login.
  expect(subB).toBe(subA);
});
