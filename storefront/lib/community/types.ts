/**
 * storefront/lib/community/types.ts
 *
 * The one schema for the mock community feed (docs/implementation/slice2b-design-note.md
 * Decision 2). Framework-agnostic: no Next.js imports.
 */

export interface Reply {
  id: string;
  authorName: string;
  postedAt: string;
  text: string;
}

export interface Post {
  id: string;
  authorName: string;
  authorHandle: string;
  postedAt: string;
  text: string;
  /** Root-relative local path under public/, never a remote URL. */
  imageUrl?: string;
  /** Required whenever imageUrl is set. */
  imageAlt?: string;
  reactions: number;
  replies: Reply[];
}
