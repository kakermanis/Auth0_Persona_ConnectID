/**
 * Tests for renderGatedArea's content render function: gated data is read
 * ONLY inside the verified branch (docs/implementation/slice2b-design-note.md Decision 1).
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let mockResult: unknown = { status: "unauthenticated" };

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: { resolveVerification: async () => mockResult },
  });
});

beforeEach(() => {
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
});

const COPY = {
  areaName: "Test Area",
  minAge: 16,
  interstitialHeading: "Age check needed for Test Area",
  introText: "Intro.",
};

async function render(result: unknown, content: () => unknown) {
  mockResult = result;
  const { renderGatedArea } = await import("./GatedAreaPage.tsx");
  const element = await renderGatedArea("16plus", COPY, content as never);
  return renderToStaticMarkup(element).replace(/&#x27;/g, "'");
}

test("verified: the content function is called once and its output is rendered", async () => {
  const calls: number[] = [];
  const html = await render({ status: "verified" }, () => {
    calls.push(1);
    return createElement("main", null, "GATED CONTENT");
  });
  assert.equal(calls.length, 1);
  assert.match(html, /GATED CONTENT/);
});

test("an async content function is awaited", async () => {
  const html = await render({ status: "verified" }, async () => createElement("main", null, "ASYNC CONTENT"));
  assert.match(html, /ASYNC CONTENT/);
});

for (const result of [
  { status: "unauthenticated" },
  { status: "unverified", lastAttempt: null },
  { status: "unverified", lastAttempt: "inconclusive" },
  { status: "config_error" },
]) {
  test(`${result.status}${"lastAttempt" in result ? ` (${String(result.lastAttempt)})` : ""}: the content function is never called and nothing gated renders`, async () => {
    const calls: number[] = [];
    const html = await render(result, () => {
      calls.push(1);
      return createElement("main", null, "GATED CONTENT");
    });
    assert.equal(calls.length, 0);
    assert.doesNotMatch(html, /GATED CONTENT/);
  });
}
