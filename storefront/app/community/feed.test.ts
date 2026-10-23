/**
 * Tests for the /community feed and /community/[postId] pages
 * (docs/slice2b-design-note.md Decisions 1 and 4, Tests 2 and 4). The guard
 * is mocked at lib/auth/session; the loader is spied on to prove gated data
 * is read only after the guard says verified.
 */
import { test, mock, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

let mockResult: unknown = { status: "unauthenticated" };
const loaderCalls: string[] = [];

before(() => {
  mock.module("@/lib/auth/session", {
    namedExports: { resolveVerification: async () => mockResult },
  });
  mock.module("@/lib/community/posts", {
    namedExports: {
      listPosts: () => {
        loaderCalls.push("listPosts");
        return realPosts.listPosts();
      },
      getPost: (id: string) => {
        loaderCalls.push(`getPost:${id}`);
        return realPosts.getPost(id);
      },
    },
  });
});

beforeEach(() => {
  loaderCalls.length = 0;
  process.env.VAULT_MIN_LEVEL = "18plus_estimated";
});

import * as realPosts from "../../lib/community/posts.ts";

const DEMO_STATEMENT =
  "This is a demonstration. Replies you write stay in your browser, are not saved and are not shared with anyone.";

async function renderFeed(result: unknown) {
  mockResult = result;
  const mod = await import("./page.tsx");
  return renderToStaticMarkup(await mod.default()).replace(/&#x27;/g, "'");
}

async function renderPost(result: unknown, postId: string) {
  mockResult = result;
  const mod = await import("./[postId]/page.tsx");
  const element = await mod.default({ params: Promise.resolve({ postId }) });
  return renderToStaticMarkup(element).replace(/&#x27;/g, "'");
}

const UNVERIFIED = [
  { status: "unauthenticated" },
  { status: "unverified", lastAttempt: null },
  { status: "unverified", lastAttempt: "inconclusive" },
  { status: "config_error" },
];

for (const result of UNVERIFIED) {
  test(`feed, ${result.status}: the loader is never called and no post content renders`, async () => {
    const html = await renderFeed(result);
    assert.deepEqual(loaderCalls, []);
    assert.doesNotMatch(html, /Mika Tanabe|@mika_pulls/);
  });

  test(`post page, ${result.status}: the loader is never called, an unknown id is NOT a 404`, async () => {
    const html = await renderPost(result, "p1");
    assert.deepEqual(loaderCalls, []);
    assert.doesNotMatch(html, /Mika Tanabe/);
    const unknown = await renderPost(result, "no-such-post");
    assert.deepEqual(loaderCalls, []);
    assert.ok(unknown.length > 0);
  });
}

test("unauthenticated and unverified callers still get the interstitial on /community and /community/p1", async () => {
  for (const result of [UNVERIFIED[0], UNVERIFIED[1]]) {
    const feed = await renderFeed(result);
    const post = await renderPost(result, "p1");
    for (const html of [feed, post]) {
      assert.match(html, /Age check needed for the Community Lounge/);
      assert.match(html, /\/auth\/login\?/);
    }
  }
});

test("verified feed: every post as a tile with initials avatar, handle, text, counts and a link to the post", async () => {
  const html = await renderFeed({ status: "verified" });
  assert.deepEqual(loaderCalls, ["listPosts"]);
  const tiles = [...html.matchAll(/<article[^>]*data-post="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(tiles.length, 9);
  assert.match(html, /@mika_pulls/);
  assert.match(html, /data-avatar="true"[^>]*>MT</);
  assert.match(html, /href="\/community\/p1"/);
  assert.match(html, /reactions/i);
  assert.match(html, /replies|reply/i);
  assert.match(html, /<img[^>]*src="\/images\/community\/emberpup-shelf\.png"[^>]*alt="[^"]+"/);
  assert.equal((html.match(/<img/g) ?? []).length, 4);
  assert.match(html, /aspect-video/);
});

test("verified feed and post pages both carry the exact demonstration statement", async () => {
  const feed = await renderFeed({ status: "verified" });
  const post = await renderPost({ status: "verified" }, "p1");
  assert.ok(feed.includes(DEMO_STATEMENT));
  assert.ok(post.includes(DEMO_STATEMENT));
});

test("verified post page: the post, its three seeded replies, and the reply box; one loader call", async () => {
  const html = await renderPost({ status: "verified" }, "p2");
  assert.deepEqual(loaderCalls, ["getPost:p2"]);
  assert.match(html, /<textarea/);
  assert.match(html, /maxLength="500"/);
  assert.match(html, /\/images\/community\/emberpup-shelf\.png/);
  assert.equal((html.match(/data-reply="/g) ?? []).length, 3);
  assert.match(html, /href="\/community"/);
});

test("verified + unknown id gives notFound (404), not a render", async () => {
  mockResult = { status: "verified" };
  const mod = await import("./[postId]/page.tsx");
  await assert.rejects(
    async () => mod.default({ params: Promise.resolve({ postId: "no-such-post" }) }),
    (error: unknown) => /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(String((error as { digest?: string }).digest ?? error)),
  );
});

const COMMUNITY_INTRO =
  "Australia's Online Safety Act 2021 (Part 4A) requires age-restricted social media platforms to take reasonable steps to stop people under 16 from having an account. The Community Lounge is a demonstration of the age check such a platform would use. To join, we need to check that you are 16 or older. You do not have to: you can decline and keep browsing the rest of the store.";

test("the interstitial carries the confirmed wording exactly, and not the old sentence that treated the Lounge as a social media service", async () => {
  for (const result of [{ status: "unauthenticated" }, { status: "unverified", lastAttempt: "not_of_age" }]) {
    const html = await renderFeed(result);
    assert.ok(html.includes(COMMUNITY_INTRO));
    assert.doesNotMatch(html, /social media services like the Community Lounge/);
    assert.doesNotMatch(html, /not_of_age|inconclusive/);
  }
});
