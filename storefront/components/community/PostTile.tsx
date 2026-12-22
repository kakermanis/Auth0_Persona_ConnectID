/**
 * storefront/components/community/PostTile.tsx
 *
 * One feed tile (docs/implementation/slice2b-design-note.md Decision 1): a plain Link into
 * the post, no client code. Server component.
 */
import Link from "next/link";
import type { Post } from "@/lib/community/types";
import { formatPostedAt } from "@/lib/community/replyThread";
import { Avatar } from "@/components/community/Avatar";

export function PostImage({ post }: { post: Post }) {
  if (post.imageUrl === undefined) {
    return null;
  }
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size local placeholder, no optimisation needed */}
      <img src={post.imageUrl} alt={post.imageAlt ?? ""} className="h-full w-full object-cover" />
    </div>
  );
}

export function PostHeader({ post }: { post: Post }) {
  return (
    <header className="flex items-center gap-3">
      <Avatar name={post.authorName} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{post.authorName}</p>
        <p className="truncate text-xs text-[var(--text-secondary)]">
          {post.authorHandle} &middot; {formatPostedAt(post.postedAt)}
        </p>
      </div>
    </header>
  );
}

export function PostTile({ post }: { post: Post }) {
  return (
    <article
      data-post={post.id}
      className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm transition-shadow hover:shadow-md"
    >
      <PostHeader post={post} />
      <p className="whitespace-pre-wrap break-words text-sm">{post.text}</p>
      <PostImage post={post} />
      <footer className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
        <span>
          {post.reactions} reactions &middot; {post.replies.length} replies
        </span>
        <Link href={`/community/${post.id}`} className="font-medium underline">
          View post and replies
        </Link>
      </footer>
    </article>
  );
}
