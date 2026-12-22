"use client";

/**
 * storefront/components/community/ReplyThread.tsx
 *
 * Replies and the Like toggle for one post (docs/implementation/slice2b-design-note.md
 * Decision 4). Everything lives in client state: no fetch, no storage, no
 * cookies. Replies vanish on reload and are invisible to every other user.
 * Reply text is rendered as plain text (React escaping), never as HTML. The
 * logic is in lib/community/replyThread.ts (pure, tested).
 */
import { useState, type FormEvent } from "react";
import type { Reply } from "@/lib/community/types";
import {
  REPLY_MAX_LENGTH,
  addReply,
  displayedReactions,
  formatPostedAt,
  toggleLike,
  type LikeState,
} from "@/lib/community/replyThread";
import { Avatar } from "@/components/community/Avatar";
import { DemoStatement } from "@/components/community/DemoStatement";

export interface ReplyThreadProps {
  postId: string;
  reactions: number;
  replies: Reply[];
}

export function ReplyThread(props: ReplyThreadProps) {
  const [replies, setReplies] = useState<Reply[]>(props.replies);
  const [like, setLike] = useState<LikeState>({ liked: false, base: props.reactions });
  const [draft, setDraft] = useState("");
  const [rejected, setRejected] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = addReply(replies, draft);
    if (!result.ok) {
      setRejected(true);
      return;
    }
    setRejected(false);
    setReplies(result.replies);
    setDraft("");
  }

  return (
    <section aria-label="Replies" className="space-y-4">
      <div className="flex items-center gap-4 text-sm">
        <button
          type="button"
          aria-pressed={like.liked}
          onClick={() => setLike(toggleLike(like))}
          className="rounded-full border border-[var(--border-color)] px-4 py-1.5 font-medium hover:bg-[var(--bg-primary)]"
        >
          {like.liked ? "Liked" : "Like"}
        </button>
        <span>
          <span data-reactions="true">{displayedReactions(like)}</span> reactions
        </span>
        <span>
          <span data-reply-count="true">{replies.length}</span> replies
        </span>
      </div>

      <ul className="space-y-3">
        {replies.map((reply) => (
          <li
            key={reply.id}
            data-reply={reply.id}
            className="flex gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3"
          >
            <Avatar name={reply.authorName} />
            <div className="min-w-0">
              <p className="text-sm">
                <span className="font-semibold">{reply.authorName}</span>{" "}
                <span className="text-xs text-[var(--text-secondary)]">{formatPostedAt(reply.postedAt)}</span>
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{reply.text}</p>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={handleSubmit} className="space-y-2">
        <label htmlFor={`reply-${props.postId}`} className="text-sm font-medium">
          Write a reply
        </label>
        <textarea
          id={`reply-${props.postId}`}
          value={draft}
          maxLength={REPLY_MAX_LENGTH}
          rows={3}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 text-sm"
        />
        {rejected && (
          <p role="status" className="text-xs">
            Please write between 1 and {REPLY_MAX_LENGTH} characters.
          </p>
        )}
        <div className="flex items-center justify-between gap-4">
          <DemoStatement />
          <button
            type="submit"
            className="shrink-0 rounded-full border border-[var(--border-color)] px-4 py-1.5 text-sm font-medium hover:bg-[var(--bg-primary)]"
          >
            Reply
          </button>
        </div>
      </form>
    </section>
  );
}
