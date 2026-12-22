/**
 * Tests for the shared product card and detail components, which take a base
 * path (/catalog or /vault) instead of being copied
 * (docs/implementation/slice3b-design-note.md Decision 3, Test 6). Static markup only.
 */
import { test, mock, before } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

before(() => {
  // next/image is CommonJS under plain node; render a plain <img> in tests.
  mock.module("next/image.js", {
    defaultExport: (props: { src: string; alt: string }) => createElement("img", { src: props.src, alt: props.alt }),
  });
  mock.module("@/lib/useCart", {
    namedExports: { useCart: () => ({ addToCart: async () => {} }) },
  });
});

const STORE_ITEM = { id: "book-1", name: "Book One", description: "A book.", price: 12.5, category: "books", minVerification: "none", imageUrl: "/images/catalog/book-1.png" };
const VAULT_ITEM = {
  id: "vault-game-x",
  name: "Game X",
  description: "Likely R18+. A game.",
  price: 99,
  category: "games",
  minVerification: "18plus_estimated",
  imageUrl: "/images/vault/game-x.png",
  rating: "R18+",
  contentAdvisory: "Strong horror imagery; dark themes",
};

async function card(item: unknown, basePath: string) {
  const { ProductCard } = await import("./ProductCard.tsx");
  return renderToStaticMarkup(createElement(ProductCard, { item: item as never, basePath })).replace(/&#x27;/g, "'");
}

test("a store card links to /catalog/<id> and shows no badge or advisory", async () => {
  const html = await card(STORE_ITEM, "/catalog");
  assert.match(html, /href="\/catalog\/book-1"/);
  assert.match(html, /Book One/);
  assert.match(html, /\$12\.50/);
  assert.doesNotMatch(html, /R18\+|Consumer advice|18\+/);
});

test("a vault card links to /vault/<id>, shows the R18+ badge and the stored-capitalisation advisory line", async () => {
  const html = await card(VAULT_ITEM, "/vault");
  assert.match(html, /href="\/vault\/vault-game-x"/);
  assert.match(html, />R18\+</);
  assert.ok(html.includes("Consumer advice: Strong horror imagery; dark themes"));
  assert.doesNotMatch(html, /verified/i);
});

test("the card source shares one implementation: no per-area copy of the card", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(import.meta.dirname, "..");
  assert.equal(existsSync(path.join(root, "app", "catalog", "CatalogCard.tsx")), false);
  assert.equal(existsSync(path.join(root, "app", "vault", "VaultCard.tsx")), false);
  assert.match(readFileSync(path.join(root, "components", "ProductCard.tsx"), "utf8"), /basePath/);
});

test("the detail view takes the same base path, shows badge and advisory only for rated items, and reuses AddToCartButton", async () => {
  const { ProductDetail } = await import("./ProductDetail.tsx");
  const vault = renderToStaticMarkup(createElement(ProductDetail, { item: VAULT_ITEM as never, basePath: "/vault", backLabel: "Back to the Vault" })).replace(/&#x27;/g, "'");
  assert.match(vault, /href="\/vault"/);
  assert.match(vault, />R18\+</);
  assert.ok(vault.includes("Consumer advice: Strong horror imagery; dark themes"));
  assert.match(vault, /Add to cart/);
  const store = renderToStaticMarkup(createElement(ProductDetail, { item: STORE_ITEM as never, basePath: "/catalog", backLabel: "Back to catalog" }));
  assert.match(store, /href="\/catalog"/);
  assert.doesNotMatch(store, /R18\+|Consumer advice/);
});

// ---- cart and payment badges (docs/implementation/slice3b-design-note.md Decision 5a) ----

test("the cart line badge component shows 18+ with the same advisory for a Vault line, and nothing for a store line", async () => {
  const { CartLineBadge } = await import("./ContentBadge.tsx");
  const vault = renderToStaticMarkup(
    createElement(CartLineBadge, { item: { minVerification: "18plus_estimated", rating: "R18+", contentAdvisory: "Strong horror imagery; dark themes" } }),
  );
  assert.match(vault, />18\+</);
  assert.ok(vault.includes("Consumer advice: Strong horror imagery; dark themes"));
  assert.doesNotMatch(vault, /verified|estimate|R18\+/i);
  assert.equal(renderToStaticMarkup(createElement(CartLineBadge, { item: { minVerification: "none" } })), "");
  assert.equal(renderToStaticMarkup(createElement(CartLineBadge, { item: {} })), "");
});

test("cart and payment views use the shared CartLineBadge and never call a selfie result verified", async () => {
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(import.meta.dirname, "..");
  for (const file of ["app/cart/CartView.tsx", "app/checkout/payment/PaymentView.tsx"]) {
    const src = readFileSync(path.join(root, file), "utf8");
    assert.match(src, /CartLineBadge/, file);
    assert.doesNotMatch(src, /age-verified|verified at|is verified/i, file);
  }
});

test("badges never appear on the home page, the store catalog page, or the public catalog API source", async () => {
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(import.meta.dirname, "..");
  for (const file of ["app/page.tsx", "app/catalog/page.tsx"]) {
    assert.doesNotMatch(readFileSync(path.join(root, file), "utf8"), /ContentBadge|CartLineBadge|R18\+|Consumer advice/, file);
  }
  for (const file of ["app/api/catalog/route.ts", "app/api/catalog/[id]/route.ts"]) {
    assert.doesNotMatch(readFileSync(path.join(root, file), "utf8"), /listVaultItems|vaultItemsUnfiltered/, file);
  }
});
