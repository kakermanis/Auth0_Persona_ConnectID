/**
 * storefront/app/community/[postId]/page.tsx
 *
 * Post detail for the mock community feed (docs/implementation/slice2b-design-note.md
 * Decisions 1 and 4). Rendered through renderGatedArea, so the guard stays
 * the only decider: the post is loaded, and an unknown id reaches notFound(),
 * ONLY for a verified caller. An unverified caller (even for an unknown id)
 * gets the interstitial and cannot tell a missing post from a present one.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { renderGatedArea, type GatedAreaCopy } from "@/components/GatedAreaPage";
import { getPost } from "@/lib/community/posts";
import { PostHeader, PostImage } from "@/components/community/PostTile";
import { ReplyThread } from "@/components/community/ReplyThread";
import { COMMUNITY_COPY } from "@/app/community/communityCopy";

export default async function CommunityPostPage({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  const copy: GatedAreaCopy = COMMUNITY_COPY;
  return renderGatedArea("16plus", copy, () => {
    const post = getPost(postId);
    if (post === undefined) {
      console.log("[debug] community post: not found");
      notFound();
    }
    console.log(`[debug] community post: replies=${post.replies.length}`);
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-8">
        <Link href="/community" className="text-sm underline">
          &larr; Back to the feed
        </Link>
        <article className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <PostHeader post={post} />
          <p className="whitespace-pre-wrap break-words text-sm">{post.text}</p>
          <PostImage post={post} />
          <ReplyThread postId={post.id} reactions={post.reactions} replies={post.replies} />
        </article>
      </main>
    );
  });
}
