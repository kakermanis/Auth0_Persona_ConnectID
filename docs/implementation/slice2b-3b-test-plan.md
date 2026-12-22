# Test Plan — Slices 2b and 3b: Community Content and Vault Content

**Owner:** `testing-strategist`. **Scope:** what the automated suites cover for the Slice 2b (16+ Community content) and Slice 3b (18+ Vault content) builds, the honest list of gaps, and the owner's live checklist. **Rationale:** the designs and compliance conditions are in [`slice2b-design-note.md`](slice2b-design-note.md) and [`slice3b-design-note.md`](slice3b-design-note.md); the gate and guard mechanics are in [`slice2a-ii-test-plan.md`](slice2a-ii-test-plan.md). This plan links to them and does not restate their reasoning.

**Why a separate file.** The project keeps one test plan per slice or slice group (`slice1b-test-plan.md`, `slice2a-ii-test-plan.md`), and `slice2a-ii-test-plan.md` is already about the guard and the Action. Slices 2b and 3b are content and storefront-only work built on that guard, so they get their own short plan rather than growing the 2a-ii document.

**Entry point.** The storefront script total is 385 tests (real run), `tsc` clean. A glob guard, `scripts/test-globs.test.mjs`, fails if a test file exists that the `test` script glob does not run, so a new test file cannot be silently skipped. Counts are re-taken from node's totals whenever tests are added.

---

## 1. Slice 2b — Community content (16+)

Both polarities are present throughout: content for a verified user, the interstitial or not-found for everyone else.

- **Data loader and schema guards (`lib/community/posts.test.ts`):** the loader and the schema guards fail loudly on malformed content (missing field, wrong type, duplicate id), rather than returning partial data.
- **Guard before read (spy tests):** the data read is never called before the guard has decided, for the feed and for a post page, including an unknown post id (an unverified caller with an unknown id sees the interstitial, not a not-found that would leak existence).
- **Content only in the verified branch:** `renderGatedArea` takes the content as a function, and the function is invoked only in the verified branch (spy asserts it is not called for unverified, unauthenticated or error states).
- **Verified user, unknown id:** `notFound()` for a verified user with an id that does not exist.
- **Replies (`ReplyThread` / `replyThread`):** input is trimmed; empty is rejected; 500-character cap; rendered as plain text; the author is "You"; Like is an ephemeral toggle; no `fetch`, no storage and no `dangerouslySetInnerHTML` in the source.
- **On-screen wording is not tested.** Page copy (the demonstration statement, the interstitial text) can change freely; tests assert behaviour, structure and gating, not exact strings.
- **Boundary tests:** no `app/api/community` route; no file writes in Community code; no remote image URLs in the content.
- **Proxy option parity** for `/community/p1`: the proxy and the page guard pass identical audience and scope options for a post page, not only for `/community` (extends Seam 6 of the 2a-ii plan).
- **Placeholder image generator tests:** every Community `imageUrl` exists on disk, is a PNG, 800x450, at most 100 KB; the generator skips existing files and regenerates with `--force`.

## 2. Slice 3b — Vault content (18+)

- **Async verification context:** the verification context used by the page, the cart and the order path is obtained asynchronously; tests cover each state (verified at the Vault level, held 16+ only, unverified, error).
- **Label hierarchy:** every combination of claim versus label, including `18plus_estimated`, so a label never overstates the held level (an estimated level is never shown as verified) and the Vault's configured level decides.
- **Collection isolation:** Vault items never appear in `/catalog`, search, home or the public API, even for a verified 18+ user. This found and fixed a real bug in `/api/catalog/[id]`, which now has its own regression test. There is no Vault image used by any Tier 0 page.
- **Vault catalog loading:**
  - the loader serves the content as authored and does not validate it (any rating, description or advisory is accepted);
  - a non-object item, an id without the `vault-` prefix, or a `minVerification` that is not an 18plus label is skipped, the other items still load, and one `[catalog]` error log names the item index, its id and the reason without any field value;
  - a skipped item is in neither the Vault nor the store; an all-skipped file gives an empty Vault plus an error log and does not throw;
  - an unreadable, malformed or non-array file still throws;
  - `minVerification` of every Vault item equals the configured level, ids are unique and every `imageUrl` is an allowed path that exists on disk.
- **Guard before read:** spy tests for `/vault` and `/vault/[id]`, including an unknown id, mirror the Community tests.
- **Vault pages:** the R18+ badge, the "Consumer advice: ..." line, card counts and links are asserted; the interstitial wording is not, and there is no demo notice to check.
- **Cart:**
  - add-to-cart returns 404 for unverified callers;
  - anonymous carts refuse Vault items;
  - the `CartItem` snapshot (rating, advice) is display-only and never a decision input.
- **Order:** `createOrder` re-checks verification with a fresh context on every call and refuses the whole order if any Vault item is present and the caller is not verified. The refusal carries the exact 403 message and a `/vault` pointer, with no age or outcome in URLs or logs (asserted).
- **Cart and payment display** carries the 18+ badge for Vault items.
- **Vault images:** each `imageUrl` is a root-relative path under `/images/vault/` with a `.png`, `.jpg` or `.jpeg` extension and the file exists; no size or dimension check (the covers are the owner's own images). The generator test checks it writes a placeholder per Vault name and never overwrites an existing file without `--force`.

---

## 3. Gaps (stated, not hidden)

1. **No browser or DOM interaction tests.** Reply, Like and add-to-cart behaviour is covered by static markup and source assertions (no `fetch`, storage or `dangerouslySetInnerHTML`; component logic functions), not by driving a rendered DOM.
2. **No Playwright end-to-end** for the Community reply flow or the Vault purchase flow. Optional for the demo; the project has ruled browser automation out for the Persona flow, and these two flows are checked by hand (section 4).
3. **Vault guard runtime mapping is tested only with the guard mocked.** The mapping of the Vault guard's `tier2` level to a real token's `osa/claims` is not exercised against a real token in the suite; the owner checks it live (section 4, item 6).
4. **Human review of the cover images** (content specialist) is in progress; the tests check file shape and existence only, not what the pictures show.
5. Gaps inherited from [`slice2a-ii-test-plan.md`](slice2a-ii-test-plan.md) section 7 still apply (no token signature verification in the page guard; no expiry or withdrawal tests).

---

## 4. Owner's live checklist

Report each as an observed fact.

1. Verified 16+ user: `/community` shows the feed and a post page opens; a reply and a Like work on the page and the reply disappears on reload.
2. Unverified user: the interstitial (not content, no redirect) appears on `/community`, `/community/p1`, `/vault` and `/vault/vault-game-gloomwood-night`.
3. Verified 18+ user: `/vault` shows 8 Vault cards and a card opens its detail page with the R18+ badge and the "Consumer advice: ..." line.
4. Add a Vault item to the cart; the cart and the payment page show the 18+ badge.
5. Place an order as an unverified user holding a Vault item (for example after verification state changed): the order is refused with the 403 message and a `/vault` pointer, with no age or outcome in the URL.
6. A verified 18+ user (real token, `VAULT_MIN_LEVEL` as configured) passes the Vault guard; a 16+-only user does not (covers the mocked-guard gap).
7. `/catalog`, search, home and the public catalog API never show a Vault item, signed in as a verified 18+ user and signed out.
