/**
 * storefront/lib/community/posts.ts
 *
 * Plain, framework-agnostic loader for the mock community feed
 * (docs/implementation/slice2b-design-note.md Decision 2). No Next.js imports, so a future
 * MCP server can import it unchanged. Mirrors lib/store/catalog.ts: fail
 * loudly (PostsDataError) on a missing or malformed file, never render junk.
 *
 * This module does no gating. Callers MUST call it only after the guard has
 * said verified (components/GatedAreaPage.tsx#renderGatedArea does).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Post, Reply } from "./types";

export class PostsDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PostsDataError";
  }
}

const DEFAULT_POSTS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "posts.json");

let postsPathOverride: string | null = null;
let cachedPosts: Post[] | null = null;

/** Test-only override of the on-disk path. Production code must never call this. */
export function __setPostsPathForTests(testPath: string): void {
  postsPathOverride = testPath;
  cachedPosts = null;
}

export function __resetPostsPathForTests(): void {
  postsPathOverride = null;
  cachedPosts = null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isIsoDateTime(value: unknown): value is string {
  return isNonEmptyString(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

function isLocalImagePath(value: unknown): value is string {
  return typeof value === "string" && /^\/(?!\/)[A-Za-z0-9/_.-]+$/.test(value);
}

function parseReply(raw: unknown, where: string): Reply {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new PostsDataError(`${where}: reply is not an object`);
  }
  const reply = raw as Record<string, unknown>;
  if (!isNonEmptyString(reply.id) || !isNonEmptyString(reply.authorName) || !isNonEmptyString(reply.text)) {
    throw new PostsDataError(`${where}: reply is missing id, authorName or text`);
  }
  if (!isIsoDateTime(reply.postedAt)) {
    throw new PostsDataError(`${where}: reply ${reply.id} has an invalid postedAt`);
  }
  return { id: reply.id, authorName: reply.authorName, postedAt: reply.postedAt, text: reply.text };
}

function parsePost(raw: unknown, index: number): Post {
  const where = `posts[${index}]`;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new PostsDataError(`${where}: post is not an object`);
  }
  const post = raw as Record<string, unknown>;
  if (!isNonEmptyString(post.id) || !isNonEmptyString(post.authorName) || !isNonEmptyString(post.authorHandle) || !isNonEmptyString(post.text)) {
    throw new PostsDataError(`${where}: missing id, authorName, authorHandle or text`);
  }
  if (!isIsoDateTime(post.postedAt)) {
    throw new PostsDataError(`${where}: invalid postedAt`);
  }
  if (typeof post.reactions !== "number" || !Number.isInteger(post.reactions) || post.reactions < 0) {
    throw new PostsDataError(`${where}: reactions must be a non-negative integer`);
  }
  if (!Array.isArray(post.replies)) {
    throw new PostsDataError(`${where}: replies must be an array`);
  }
  const parsed: Post = {
    id: post.id,
    authorName: post.authorName,
    authorHandle: post.authorHandle,
    postedAt: post.postedAt,
    text: post.text,
    reactions: post.reactions,
    replies: post.replies.map((reply) => parseReply(reply, where)),
  };
  if (post.imageUrl !== undefined) {
    if (!isLocalImagePath(post.imageUrl)) {
      throw new PostsDataError(`${where}: imageUrl must be a local root-relative path`);
    }
    if (!isNonEmptyString(post.imageAlt)) {
      throw new PostsDataError(`${where}: imageAlt is required when imageUrl is set`);
    }
    parsed.imageUrl = post.imageUrl;
    parsed.imageAlt = post.imageAlt;
  }
  return parsed;
}

function loadPosts(): Post[] {
  if (cachedPosts !== null) {
    return cachedPosts;
  }
  let text: string;
  try {
    text = readFileSync(postsPathOverride ?? DEFAULT_POSTS_PATH, "utf8");
  } catch {
    throw new PostsDataError("posts file could not be read");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PostsDataError("posts file is not valid JSON");
  }
  if (!Array.isArray(raw)) {
    throw new PostsDataError("posts file must contain an array");
  }
  const posts = raw.map(parsePost);
  if (new Set(posts.map((post) => post.id)).size !== posts.length) {
    throw new PostsDataError("post ids are not unique");
  }
  cachedPosts = posts;
  return posts;
}

/** All posts, in file order. A copy, so callers cannot mutate the cache. */
export function listPosts(): Post[] {
  return [...loadPosts()];
}

/** One post by id, or undefined. Own-property lookup only. */
export function getPost(id: string): Post | undefined {
  return loadPosts().find((post) => post.id === id);
}
