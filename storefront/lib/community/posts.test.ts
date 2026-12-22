/**
 * Tests for the framework-agnostic community posts loader
 * (docs/implementation/slice2b-design-note.md Decision 2 and Tests 1).
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readdirSync, readFileSync, statSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  listPosts,
  getPost,
  PostsDataError,
  __setPostsPathForTests,
  __resetPostsPathForTests,
} from "./posts.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const tmpDirs: string[] = [];

function fixture(content: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "posts-"));
  tmpDirs.push(dir);
  const file = path.join(dir, "posts.json");
  writeFileSync(file, content);
  return file;
}

afterEach(() => {
  __resetPostsPathForTests();
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const GOOD = {
  id: "t1",
  authorName: "A B",
  authorHandle: "@ab",
  postedAt: "2026-10-18T09:12:00Z",
  text: "hello",
  reactions: 3,
  replies: [{ id: "t1-r1", authorName: "C D", postedAt: "2026-10-18T09:40:00Z", text: "hi" }],
};

test("the seed file loads: 9 posts, unique ids, 3 replies each, 4 images", () => {
  const posts = listPosts();
  assert.equal(posts.length, 9);
  assert.equal(new Set(posts.map((p) => p.id)).size, 9);
  assert.ok(posts.every((p) => p.replies.length === 3));
  assert.equal(posts.filter((p) => p.imageUrl !== undefined).length, 4);
});

test("getPost returns the post, and undefined for an unknown id", () => {
  assert.equal(getPost("p1")?.id, "p1");
  assert.equal(getPost("nope"), undefined);
  assert.equal(getPost("__proto__"), undefined);
});

test("every post with an imageUrl has non-empty imageAlt, a root-relative path, and the file exists under public/", () => {
  for (const post of listPosts()) {
    if (post.imageUrl === undefined) {
      continue;
    }
    assert.ok(post.imageAlt && post.imageAlt.length > 0, post.id);
    assert.match(post.imageUrl, /^\/images\/community\/[a-z0-9-]+\.png$/);
    assert.equal(existsSync(path.join(root, "public", post.imageUrl)), true, post.imageUrl);
  }
});

test("a missing file fails loudly with a defined error", () => {
  __setPostsPathForTests(path.join(os.tmpdir(), "does-not-exist-posts.json"));
  assert.throws(() => listPosts(), PostsDataError);
});

test("malformed JSON and non-array roots fail loudly", () => {
  for (const content of ["{not json", "{}", "null", '"x"']) {
    __setPostsPathForTests(fixture(content));
    assert.throws(() => listPosts(), PostsDataError, content);
  }
});

test("schema guards: each invalid twin throws, the valid twin loads", () => {
  __setPostsPathForTests(fixture(JSON.stringify([GOOD])));
  assert.equal(listPosts().length, 1);
  const invalid: [string, unknown][] = [
    ["missing text", { ...GOOD, text: undefined }],
    ["empty id", { ...GOOD, id: "" }],
    ["reactions not a number", { ...GOOD, reactions: "3" }],
    ["negative reactions", { ...GOOD, reactions: -1 }],
    ["bad postedAt", { ...GOOD, postedAt: "yesterday" }],
    ["replies not an array", { ...GOOD, replies: null }],
    ["bad reply", { ...GOOD, replies: [{ id: "x" }] }],
    ["imageUrl without imageAlt", { ...GOOD, imageUrl: "/images/community/a.png" }],
    ["remote imageUrl", { ...GOOD, imageUrl: "https://example.com/a.png", imageAlt: "a" }],
    ["protocol-relative imageUrl", { ...GOOD, imageUrl: "//example.com/a.png", imageAlt: "a" }],
  ];
  for (const [label, bad] of invalid) {
    __setPostsPathForTests(fixture(JSON.stringify([bad])));
    assert.throws(() => listPosts(), PostsDataError, label);
  }
});

test("duplicate post ids fail loudly", () => {
  __setPostsPathForTests(fixture(JSON.stringify([GOOD, GOOD])));
  assert.throws(() => listPosts(), PostsDataError);
});

test("loader result is not mutated through the returned arrays", () => {
  const first = listPosts();
  first.pop();
  assert.equal(listPosts().length, 9);
});

// ---- boundary: static facts about the community area ----

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) {
    return out;
  }
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.test\./.test(name)) {
      out.push(full);
    }
  }
  return out;
}

test("boundary: no api/community or api/lounge route exists", () => {
  assert.equal(existsSync(path.join(root, "app", "api", "community")), false);
  assert.equal(existsSync(path.join(root, "app", "api", "lounge")), false);
});

test("boundary: nothing under lib/community or app/community writes files", () => {
  const files = [...walk(path.join(root, "lib", "community")), ...walk(path.join(root, "app", "community"))];
  assert.ok(files.length > 0);
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /writeFile|appendFile|createWriteStream|mkdirSync/, file);
  }
});

test("boundary: the posts data lives under lib/, not public/, and has no http(s) image URL", () => {
  assert.equal(existsSync(path.join(root, "public", "posts.json")), false);
  const raw = readFileSync(path.join(root, "lib", "community", "data", "posts.json"), "utf8");
  assert.doesNotMatch(raw, /"imageUrl":\s*"(https?:)?\/\//);
});
