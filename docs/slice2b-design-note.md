# Slice 2b Design Note: Community Content (Mock Social Feed)

**Owner:** `solution-architect` (facilitating `storefront-engineer`, `pokemon-anime-content-specialist`, `osa-compliance-specialist`, `testing-strategist`). **Scope:** the decisions for the content behind the Slice 2a `/community` gate. **Must NOT contain:** gate mechanics (see `docs/slice2a-design-note.md`), cross-slice principles (see `docs/solutionArchitecture.md`, Principle 12), or sequencing and status (see `docs/buildPlan.md`). The Vault counterpart is `docs/slice3b-design-note.md`.

**Status:** Design agreed with the owner. `osa-compliance-specialist` has approved with conditions A to C (see Compliance position). Content is authored and has passed compliance review; images, the build and release checks remain.

## Framing

Concept demo, never production, nothing persisted. The feed demonstrates "a social media service behind a 16+ gate". It is a mock: no database, no server writes, no files written, no external services, no remote images.

## Compliance position (`osa-compliance-specialist`: approved with conditions)

A mock feed whose replies are never shared does not meet the s 63C definition of a social media service (it has no significant purpose of enabling social interaction between end-users), so the 16+ gate is not statutorily required for it. The framing holds as a demonstration of the gate a real social area would need. Conditions:

- **A. On-page statement.** The feed page and each post page show, next to the reply box, exactly: "This is a demonstration. Replies you write stay in your browser, are not saved and are not shared with anyone."
- **B. Interstitial wording.** The interstitial must not claim the demo area is legally required to be 16+. If it cites the Act, it says Part 4A (s 63D) applies to social media services, not that this page is one. `storefront/app/community/page.tsx` `COPY.introText` currently says "social media services like the Community Lounge must take reasonable steps...", which treats the Lounge as one; `storefront-engineer` rewords it (a build task). `osa-compliance-specialist` has confirmed this exact `COPY.introText`:

  "Australia's Online Safety Act 2021 (Part 4A) requires age-restricted social media platforms to take reasonable steps to stop people under 16 from having an account. The Community Lounge is a demonstration of the age check such a platform would use. To join, we need to check that you are 16 or older. You do not have to: you can decline and keep browsing the rest of the store."

  Conditions on that confirmation: the page-level demonstration statement beside the reply box (condition A) stays, since the interstitial does not replace it; the page (i) disclosures required by criterion B of the Slice 2a design note remain on the page before the Persona redirect; and nothing on this page shows `last_attempt` or any age wording.
- **C. Reopen trigger.** If replies are ever shared between users, the moderation question and the compliance review reopen.

## Decisions

### 1. Routes and gating

- `/community` is the feed. `/community/[postId]` is a post's detail view. Both are server components that render through `renderGatedArea("16plus", copy, ...)` in `components/GatedAreaPage.tsx`. The guard (`resolveVerification`) stays the only decider.
- `renderGatedArea` changes (a behaviour-preserving refactor first, its own commit): it takes a `content` render function instead of the static `contentText`, and calls it only in the verified branch. The posts file is therefore never read, and an unknown `postId` never reaches `notFound()`, for an unverified caller. An unverified caller cannot tell a missing post from a present one.
- `proxy.ts` already refreshes the Community token for `/community/...` (`gatedRefreshFor` matches by prefix). No gate change.
- A deep link to `/community/[postId]` by an unverified user shows the existing interstitial; after step-up they land on `/community` (the feed), because `returnTo` is the gate config's route. Accepted for a demo.
- No data API. Posts are loaded by the server component directly from the JSON file; there is no `/api/community/*` route (so no second place to apply the guard). The PRD's `/api/lounge/*` REST routes are not built for this slice.

### 2. Data

- Owner module: `storefront/lib/community/posts.ts`, framework-agnostic like `lib/store` (no Next.js imports; the future MCP server can import it). It exposes `listPosts()` and `getPost(id)`. Loader behaviour mirrors `catalog.ts` (fail loudly on a missing or malformed file).
- File: `storefront/lib/community/data/posts.json`. It lives under `lib/`, not `public/`, so it is never served as a static file.
- Schema (one type in `lib/community/types.ts`):
  - `Post`: `id`, `authorName`, `authorHandle` (fictional), `postedAt` (ISO), `text`, `imageUrl?` (root-relative local path), `imageAlt` (required when `imageUrl` is set), `reactions` (number), `replies: Reply[]`.
  - `Reply`: `id`, `authorName`, `postedAt`, `text`.
- Avatars are not files: the UI draws a coloured circle with the author's initials (CSS, derived from `authorName`). No avatar assets, nothing to source.
- All authors are fictional. No real person, real handle, real brand account, link, email, phone number or location.

### 3. Images

- Post images are local files under `storefront/public/images/community/`, at most 100 KB each. No remote images, no `next.config` remote patterns, and the catalog images are not reused.
- They are script-generated placeholders: simple abstract or typographic cards in the app's palette (`docs/styles/`), with no text naming a real person and no real franchise artwork. A small committed node script, `storefront/scripts/generate-placeholder-art.mjs`, writes SVG cards and rasterises them to PNG with `sharp`, which is already installed as a Next.js dependency (no new dependency is added; if `sharp` were ever absent, the lightest fallback is SVG files, but `next.config.ts` records that SVG rendering caused browser problems, so PNG is preferred). The same script produces the Vault placeholders (`docs/slice3b-design-note.md`).
- **One file per image, replaceable by overwriting.** Each image referenced in `posts.json` is its own file with a stable, descriptive filename (for example `pull-day-holo.png`), referenced by that root-relative path. No sprite sheets, no inlined data URIs or base64 in the JSON or components, and no build-time image import, bundling or hashing that would change the URL. Placeholder filenames match `posts.json` exactly, extension included. The owner replaces an image by overwriting the file under the same name and extension; no code or JSON change is needed. A replacement with a different extension (for example `.jpeg`, as the catalog images use) needs the JSON edited, so the owner should export replacements as PNG.
- **The four Community images** (800 x 450 PNG, typographic or simple-shape cards in the app palette, no figures or real franchise art; the generator renders each from this table):

  | File | Card |
  |---|---|
  | `emberpup-shelf.png` | Orange and warm-brown shelf lines with a row of simple rounded fox-puppy silhouettes and the title "Emberpup shelf" |
  | `meetup-banner.png` | Typographic banner reading "Cinderpeak Meetup" with simple flame and lantern shapes |
  | `tidalfin-sketch.png` | Blue and white sketch-style card of a leaping fish-like shape over wave lines, titled "Tidalfin" |
  | `trade-piles.png` | Three labelled rectangles (stacked card-pile shapes) reading "Keep", "Trade", "Gift" |

- **Fixed format and size.** All Community placeholders are PNG (JPEG is also acceptable for replacements), 800 x 450 pixels (16:9), at most 100 KB each. The post tile and detail view render images in a fixed 16:9 container, so a replacement of the same dimensions drops in without layout changes. A test checks that every referenced file exists and has the expected dimensions.
- **The generator never clobbers owner files.** The script is rerunnable, and it skips any file that already exists unless run with an explicit `--force` flag, so an image the owner has replaced is never overwritten.
- Text-only posts remain allowed, and about two thirds of the seed posts are text-only. The `imageUrl`/`imageAlt` schema is unchanged, so the owner can replace any file later under the same name.
- Static files under `public/` are reachable by URL without the guard. That is acceptable because the placeholders are abstract and all-ages; the guard protects the page and its data.

### 4. Replies and reactions (client state only)

- `/community/[postId]` renders a server shell (post and seeded replies loaded post-guard) and one client component, `ReplyThread`, which receives the seeded replies as props and holds the list in `useState`.
- A reply is added optimistically to local state. The author is the fixed label "You". Text is plain, trimmed, non-empty, capped at 500 characters, and rendered as text (React escaping; no HTML, no markdown, no link rendering). Nothing is sent anywhere: no `fetch`, no route handler, no storage (no `localStorage`/`sessionStorage`/cookies). Reload clears the replies. Replies are invisible to every other user.
- The demonstration statement (condition A) is rendered with the reply box on both the feed and post pages.
- The seeded poll-like post (`p7`) is plain text; there is no poll schema, and replies act as the votes.
- A per-post Like toggle (in `ReplyThread`'s client state) adds or removes one from the displayed reaction count. It is ephemeral like replies: no request, no storage.
- Feed tiles are plain `Link`s and need no client code. The feed page is entirely a server component.

### 5. Content rule for the 16+ community

The gate exists because of the social interaction, not because the content is mature. Seed content is on-brand fandom chat (pulls, collection shelf photos, favourite starters, anime episode talk, trade-day excitement) and must be age-appropriate for a 16+ audience:

- No sexual or suggestive content, no graphic violence, no slurs or strong profanity, no self-harm or drug content, no gambling or real-money trading, no politics.
- No real people, real usernames, personal details, links, or requests to contact someone off-platform.
- No R18+ product talk (that belongs behind the Vault gate).
- Invented titles and names only, consistent with `docs/slice1b-catalog-content-note.md`.

Because replies are never persisted or shared, no moderation pipeline is built (YAGNI). Condition C above reopens this if replies are ever shared.

### 6. Tests (minimal, test-first)

1. `posts.ts`: loads the seed file; missing or malformed file throws a defined error; `getPost` returns undefined for an unknown id; every post has `imageAlt` when it has `imageUrl`; every `imageUrl` exists on disk under `public/`; ids are unique.
2. Guard: with `resolveVerification` mocked to unverified, `/community` and `/community/[postId]` render the interstitial and never call `listPosts`/`getPost` (spy), and an unknown id gives the interstitial, not a 404. Verified renders the feed and the post; verified plus unknown id gives a 404.
3. `ReplyThread`: the Like toggle changes the count by one and back; adding a reply shows it; an empty or whitespace reply is rejected; over 500 characters is rejected; a reply containing markup renders as text; a fresh mount shows only the seeded replies and the seeded count; no `fetch`, `localStorage`, `sessionStorage` or cookie access occurs (spy).
4. The exact demonstration statement is present on the feed page and on a post page, adjacent to the reply box; the `/community` interstitial copy contains no sentence stating the Lounge is itself a social media service or is legally required to be 16+, and still cites Part 4A (s 63D) only as applying to social media services.
5. Design-boundary additions (static, like `designBoundary.test.ts`): no `app/api/community` or `app/api/lounge` directory exists; nothing under `lib/community` or `app/community` writes files (`writeFile`, `appendFile`, `createWriteStream`); no `http(s)://` image URL in the seed file.
6. One e2e (existing Playwright setup): a verified user opens a post, adds a reply, sees it, reloads, and it is gone.

## Reviews and what each needs

- Compliance has reviewed the authored posts and replies: approved with no edits. Release review: `pokemon-anime-content-specialist` viewed all four Community PNGs on 2026-10-23 and all passed the safety criteria (typographic or abstract only; no figures, bodies, faces, gore or suggestive shapes; no real franchise art; benign filenames and alt text); any replacement the owner supplies needs the same check. One generator fix requested at that review is made by `storefront-engineer`: the `meetup-banner` flames no longer overlap the title. The build also confirms the four files exist under `public/images/community/`.
- `pokemon-anime-content-specialist` (has authored `posts.json`: 9 posts, 3 seeded replies each, 4 with images; fictional authors): about 8 to 10 posts, 2 to 4 seeded replies each, fictional authors only; confirms it meets the content rule and is correctly Tier 1; says which posts carry a placeholder image and what each card should show.
- `osa-compliance-specialist` (approved with conditions A to C above): re-reviews the built interstitial and statement placement at build sign-off.
- `testing-strategist`: turn the test list above into the slice test plan and gate it.
- `project-owner`: update `docs/buildPlan.md` Slice 2b (see Contradictions).

## Contradictions with existing documents

- `docs/buildPlan.md` Slice 2b mentions "board/groups/posting UI and API routes". This note replaces that: a feed and detail view, no groups, no API routes, no posting to a server. `project-owner` to correct.
- The PRD names the area `/lounge` with `/api/lounge/*` routes and MCP tools `get_lounge_posts` and `post_lounge_message`. The built route is `/community`. Slice 3c should treat `get_lounge_posts` as a read of the same seed file through `lib/community`, and `post_lounge_message` as a non-persistent acknowledgement at most; `solution-architect` to settle in Slice 3c.
