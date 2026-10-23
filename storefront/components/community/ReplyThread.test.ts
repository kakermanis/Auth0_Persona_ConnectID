/**
 * Tests for the ReplyThread client component (docs/slice2b-design-note.md
 * Decision 4, Test 3): static markup of the initial state plus source-level
 * guarantees (the repo has no DOM test framework).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReplyThread } from "./ReplyThread.tsx";

const root = path.resolve(import.meta.dirname, "..", "..");
const source = readFileSync(path.join(root, "components", "community", "ReplyThread.tsx"), "utf8");

const SEED = [
  { id: "a", authorName: "Jules Okafor", postedAt: "2026-10-18T09:40:00Z", text: "<b>seeded</b> one" },
  { id: "b", authorName: "Priya Anand", postedAt: "2026-10-18T10:05:00Z", text: "seeded two" },
];

function render(): string {
  return renderToStaticMarkup(createElement(ReplyThread, { postId: "p1", reactions: 42, replies: SEED })).replace(/&#x27;/g, "'");
}

test("a fresh mount shows only the seeded replies and the seeded count, un-liked", () => {
  const html = render();
  assert.equal((html.match(/data-reply="/g) ?? []).length, 2);
  assert.match(html, /data-reactions="true"[^>]*>42</);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /Jules Okafor/);
});

test("reply text renders as escaped plain text, never as HTML", () => {
  const html = render();
  assert.match(html, /&lt;b&gt;seeded&lt;\/b&gt; one/);
  assert.doesNotMatch(html, /<b>seeded/);
});

test("the reply box: textarea capped at 500, a submit button, and the exact demonstration statement beside it", () => {
  const html = render();
  assert.match(html, /<textarea[^>]*maxLength="500"/);
  assert.match(html, /<button[^>]*type="submit"/);
  assert.ok(html.includes("This is a demonstration. Replies you write stay in your browser, are not saved and are not shared with anyone."));
  const box = html.indexOf("<textarea");
  const statement = html.indexOf("This is a demonstration");
  assert.ok(Math.abs(statement - box) < 800, "statement is adjacent to the reply box");
});

test("no network, storage or HTML injection in the component source", () => {
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|indexedDB|navigator\.sendBeacon|WebSocket/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/);
  assert.doesNotMatch(source, /next\/headers|cookies\(/);
  assert.match(source, /^"use client";/);
  assert.match(source, /useState/);
});

test("the reply and like logic comes from the pure module, not re-implemented in the component", () => {
  assert.match(source, /from "@\/lib\/community\/replyThread"/);
  assert.match(source, /addReply\(/);
  assert.match(source, /toggleLike\(/);
});
