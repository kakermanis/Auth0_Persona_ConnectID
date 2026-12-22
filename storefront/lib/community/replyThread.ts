/**
 * storefront/lib/community/replyThread.ts
 *
 * Pure (no React, no Next.js) logic behind the ReplyThread client component
 * (docs/implementation/slice2b-design-note.md Decision 4). Replies and likes live only in
 * client state: nothing here sends or stores anything.
 */
import type { Reply } from "./types";

export const REPLY_MAX_LENGTH = 500;
export const YOU_LABEL = "You";

export type AddReplyResult = { ok: true; replies: Reply[] } | { ok: false };

/** Trims, rejects empty or over-long text, and appends an optimistic "You" reply. */
export function addReply(replies: Reply[], rawText: string): AddReplyResult {
  const text = rawText.trim();
  if (text === "" || text.length > REPLY_MAX_LENGTH) {
    return { ok: false };
  }
  const yourCount = replies.filter((reply) => reply.authorName === YOU_LABEL).length;
  const reply: Reply = {
    id: `you-${yourCount + 1}`,
    authorName: YOU_LABEL,
    postedAt: new Date().toISOString(),
    text,
  };
  return { ok: true, replies: [...replies, reply] };
}

export interface LikeState {
  liked: boolean;
  /** The seeded reaction count, never changed. */
  base: number;
}

export function toggleLike(state: LikeState): LikeState {
  return { liked: !state.liked, base: state.base };
}

export function displayedReactions(state: LikeState): number {
  if (state.liked) {
    return state.base + 1;
  }
  return state.base;
}

/** Up to two initials for the CSS avatar circle. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word !== "");
  if (words.length === 0) {
    return "?";
  }
  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A fixed, timezone-independent label (UTC) so server and client render the same text. */
export function formatPostedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${hours}:${minutes} UTC`;
}
