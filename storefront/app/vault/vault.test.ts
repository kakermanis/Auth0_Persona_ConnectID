/**
 * Tests for /vault (catalogue grid) and /vault/[id] (detail)
 * (docs/slice3b-design-note.md Decisions 2, 3 and 5a, Tests 3, 3a, 6). The
 * guard is mocked at lib/auth/session; the vault loader is spied on to
 * prove gated data is read only after the guard says verified.
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as realCatalog from "../../lib/store/catalog.ts";

let mockResult: unknown = { status: "unauthenticated" };
const loaderCalls: string[] = [];

before(() => {
  mock.module("next/image.js", {
    defaultExport: (props: { src: string; alt: string }) => createElement("img", { src: props.src, alt: props.alt }),
  });
  mock.module("@/lib/useCart", { namedExports: { useCart: () => ({ addToCart: async () => {} }) } });
  mock.module("@/lib/auth/session", { namedExports: { resolveVerification: async () => mockResult } });
  mock.module("@/lib/store/catalog", {
    namedExports: {
      ...realCatalog,
      listVaultItems: (context: never) => {
        loaderCalls.push("listVaultItems");
        return realCatalog.listVaultItems(context);
      },
      getCatalogItem: (id: string, context: never) => {
        loaderCalls.push(`getCatalogItem:${id}`);
        return realCatalog.getCatalogItem(id, context);
      },
    },
  });
  mock.module("@/lib/auth/verificationContext", {
    namedExports: {
      buildVerificationContext: async () => {
        loaderCalls.push("buildContext");
        return { tier2: "18plus_estimated" };
      },
    },
  });
});

beforeEach(() => {
  loaderCalls.length = 0;
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
});

const INTRO =
  "The Collector's Vault sells products that are rated, or likely to be rated, R18+ under the Australian Classification scheme, for example for strong violence, horror or mature themes. This is Class 2 material under Part 9 of the Online Safety Act 2021, and access is restricted to adults.";
const NOTICE = "Titles here are invented for this demonstration and are not officially classified.";

async function renderList(result: unknown) {
  mockResult = result;
  const mod = await import("./page.tsx");
  return renderToStaticMarkup(await mod.default()).replace(/&#x27;/g, "'");
}

async function renderDetail(result: unknown, id: string) {
  mockResult = result;
  const mod = await import("./[id]/page.tsx");
  const element = await mod.default({ params: Promise.resolve({ id }) });
  return renderToStaticMarkup(element).replace(/&#x27;/g, "'");
}

const UNVERIFIED = [
  { status: "unauthenticated" },
  { status: "unverified", lastAttempt: null },
  { status: "unverified", lastAttempt: "inconclusive" },
  { status: "config_error" },
];

for (const result of UNVERIFIED) {
  test(`list, ${result.status}: no vault data is read and none renders`, async () => {
    const html = await renderList(result);
    assert.deepEqual(loaderCalls, []);
    assert.doesNotMatch(html, /Hollowbell|R18\+<|Consumer advice/);
  });

  test(`detail, ${result.status}: no vault data is read; an unknown id is NOT a 404`, async () => {
    const html = await renderDetail(result, "vault-game-gloomwood-night");
    assert.deepEqual(loaderCalls, []);
    assert.doesNotMatch(html, /Gloomwood: Long Night/);
    await renderDetail(result, "vault-no-such-item");
    assert.deepEqual(loaderCalls, []);
  });
}

test("an unverified caller gets the interstitial with the exact Vault intro", async () => {
  const list = await renderList({ status: "unauthenticated" });
  const detail = await renderDetail({ status: "unverified", lastAttempt: null }, "vault-game-gloomwood-night");
  for (const html of [list, detail]) {
    assert.ok(html.includes(INTRO));
    assert.match(html, /Age check needed for the Collector's Vault/);
    assert.match(html, /\/auth\/login\?/);
    assert.doesNotMatch(html, /rated or similar/);
  }
});

test("verified list: eight cards with the R18+ badge and advisory line, the demo notice exactly once, links into /vault/<id>", async () => {
  const html = await renderList({ status: "verified" });
  assert.deepEqual(loaderCalls, ["buildContext", "listVaultItems"]);
  assert.equal((html.match(/<li /g) ?? []).length, 8);
  assert.equal((html.match(/>R18\+</g) ?? []).length, 8);
  assert.equal((html.match(/Consumer advice: /g) ?? []).length, 8);
  assert.ok(html.includes("Consumer advice: High-impact horror themes; strong fantasy violence"));
  assert.equal(html.split(NOTICE).length - 1, 1);
  assert.match(html, /href="\/vault\/vault-game-gloomwood-night"/);
  assert.match(html, /Add to cart/);
  assert.doesNotMatch(html, /href="\/catalog\/vault/);
  assert.doesNotMatch(html, /verified|Persona/i);
});

test("verified detail: the item, badge and advisory, and a back link to the Vault", async () => {
  const html = await renderDetail({ status: "verified" }, "vault-game-gloomwood-night");
  assert.match(html, /Gloomwood: Long Night/);
  assert.match(html, />R18\+</);
  assert.match(html, /Consumer advice: /);
  assert.match(html, /href="\/vault"/);
  assert.match(html, /Add to cart/);
});

test("verified + unknown id gives notFound (404), including a store id (not a Vault item)", async () => {
  mockResult = { status: "verified" };
  const mod = await import("./[id]/page.tsx");
  for (const id of ["vault-no-such-item", "book-manga-flamewing-vol1"]) {
    await assert.rejects(
      async () => mod.default({ params: Promise.resolve({ id }) }),
      (error: unknown) => /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(String((error as { digest?: string }).digest ?? error)),
      id,
    );
  }
});

test("'adult' is never used in a sexual sense in Vault page copy", async () => {
  const html = await renderList({ status: "verified" });
  assert.doesNotMatch(html, /adult (content|collectible|toy)/i);
});
