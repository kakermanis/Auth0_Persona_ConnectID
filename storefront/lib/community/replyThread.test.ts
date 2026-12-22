/**
 * Tests for the pure reply/like logic behind ReplyThread
 * (docs/implementation/slice2b-design-note.md Decision 4). Client state only; nothing is
 * sent or stored.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addReply, toggleLike, REPLY_MAX_LENGTH, initialsOf, formatPostedAt } from "./replyThread.ts";
import type { Reply } from "./types.ts";

const SEED: Reply[] = [{ id: "s1", authorName: "Jules Okafor", postedAt: "2026-10-18T09:40:00Z", text: "seeded" }];

test("addReply appends a 'You' reply with trimmed text, and does not mutate the input", () => {
  const result = addReply(SEED, "  hello there  ");
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.replies.length, 2);
    assert.equal(result.replies[1].authorName, "You");
    assert.equal(result.replies[1].text, "hello there");
    assert.equal(result.replies[1].id, "you-1");
  }
  assert.equal(SEED.length, 1);
});

test("an empty or whitespace-only reply is rejected", () => {
  for (const text of ["", "   ", "\n\t "]) {
    const result = addReply(SEED, text);
    assert.equal(result.ok, false, JSON.stringify(text));
  }
});

test("over 500 characters is rejected, exactly 500 is accepted (counted after trimming)", () => {
  assert.equal(REPLY_MAX_LENGTH, 500);
  assert.equal(addReply(SEED, "x".repeat(501)).ok, false);
  assert.equal(addReply(SEED, "x".repeat(500)).ok, true);
  assert.equal(addReply(SEED, `  ${"x".repeat(500)}  `).ok, true);
});

test("markup is kept as literal text (rendering escapes it); no transformation", () => {
  const result = addReply(SEED, "<script>alert(1)</script> **bold** https://example.com");
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.replies[1].text, "<script>alert(1)</script> **bold** https://example.com");
  }
});

test("the new reply id is unique across repeated adds", () => {
  let replies = SEED;
  for (let i = 0; i < 3; i += 1) {
    const result = addReply(replies, `r${i}`);
    assert.ok(result.ok);
    if (result.ok) {
      replies = result.replies;
    }
  }
  assert.equal(new Set(replies.map((r) => r.id)).size, replies.length);
});

test("toggleLike changes the displayed count by one and back", () => {
  const on = toggleLike({ liked: false, base: 42 });
  assert.deepEqual(on, { liked: true, base: 42 });
  const off = toggleLike(on);
  assert.deepEqual(off, { liked: false, base: 42 });
});

test("initialsOf: up to two letters from the name; safe for odd input", () => {
  assert.equal(initialsOf("Mika Tanabe"), "MT");
  assert.equal(initialsOf("Jules"), "J");
  assert.equal(initialsOf("  priya   anand  bright "), "PA");
  assert.equal(initialsOf("You"), "Y");
  assert.equal(initialsOf(""), "?");
});

test("formatPostedAt is deterministic (UTC) and falls back safely", () => {
  assert.equal(formatPostedAt("2026-10-18T09:12:00Z"), formatPostedAt("2026-10-18T09:12:00Z"));
  assert.match(formatPostedAt("2026-10-18T09:12:00Z"), /18 Oct/);
  assert.equal(formatPostedAt("not a date"), "");
});
