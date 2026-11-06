# Slice 3b Design Note: Vault Content (Tier 2, 18+)

**Owner:** `solution-architect` (facilitating `storefront-engineer`, `pokemon-anime-content-specialist`, `osa-compliance-specialist`, `testing-strategist`). **Scope:** what the Collector's Vault sells, the content rule that bounds it, and how it reuses the storefront's catalog, cart and checkout. **Must NOT contain:** gate mechanics (see `docs/slice2a-design-note.md`), cross-slice principles (see `docs/solutionArchitecture.md`, Principle 12), or sequencing and status (see `docs/buildPlan.md`). The Community counterpart is `docs/slice2b-design-note.md`.

**Status:** Design agreed with the owner. `osa-compliance-specialist` has approved with conditions (see Compliance position). Content is authored and has passed compliance review; images, the build and release checks remain.

## Framing

Concept demo, never production, nothing persisted beyond the existing in-memory cart and order stores. The Vault demonstrates "age-restricted goods behind an 18+ gate, purchasable only by verified users".

## Compliance position (`osa-compliance-specialist`: approved with conditions)

The allowed band (R18+ for strong violence, horror, and mature themes and language, non-sexual) fits the Class 2 definition in s 107. Titles are invented, so "likely R18+" is self-assessed; this is accepted for the demo. The card badge reads the item's `rating` field ("R18+"), and the once-per-page notice in Decision 2 states the titles are not officially classified. Compliance has reviewed the authored files and found the Vault items plausible for the demo under these conditions. The Vault file is assumed to be entirely 18+ material and the code does not check its content (Decision 3, Loader). Conditions are stated where they apply: the interstitial and page copy (Decision 2), images (Decision 3), purchase (Decision 4) and badges (Decision 5).

## Decisions

### 1. What the Vault is

The Vault sells fictional, invented-title collectibles that are R18+ (or likely R18+) by Australian classification because of violence, horror or mature themes. Every Vault item is R18+ or likely R18+ and so Class 2 in the sense of Part 9 s 107, which is what justifies the 18+ gate. Note that X18+ and Category 1 or 2 restricted material are also Class 2 under s 107; Decision 2 excludes them as a content decision for the demo, not because they fall outside Part 9. High-value or "collector grade" items that are not age-restricted by classification do not belong here (they would dilute the statutory story); they belong in the main store.

Authored set: 8 items, 2 per category, ids prefixed `vault-`, `minVerification` `18plus_estimated`, `rating` `R18+`, prices in decimal dollars like the main catalog (for example 89.95; there is no stock field on any catalog item and none is added). Item kinds:

| Category | Examples (invented) |
|---|---|
| `anime-box-sets` | R18+ rated dark-fantasy or war anime blu-ray box set, limited edition with art cards |
| `manga` | Mature seinen horror or crime manga volumes, collector slipcase edition |
| `art-books` | Mature-themed artbook (dark creature design, gothic concept art), non-sexual |
| `games` | R18+ rated action/horror game, physical collector's edition |

### 2. Content rule (authoring policy for every Vault item, listing text and image; not enforced by code)

Material in the Vault MUST NOT be sexually explicit and MUST NOT contain nudity or sexual content of any kind.

- Allowed rating band: only products likely rated **R18+** (self-assessed for invented titles), by reason of high-impact violence, horror, or mature themes and language, non-sexual. Items must read as high-impact (strong violence, strong horror, mature themes), not as MA15+. Nothing below R18+ (MA15+ and lower go to the main store only if all-ages suitable, otherwise they are out of scope).
- The Vault catalog file is assumed to hold only 18+ material. Nothing in the code validates or filters its content (`rating`, `description`, `contentAdvisory` and every other field are free text, served as authored); the authors and `pokemon-anime-content-specialist` review are the control.
- Explicitly excluded (a content decision for the demo; X18+ and Category 1 or 2 restricted are also Class 2 under s 107): X18+, Category 1 or 2 restricted, anything sexual or suggestive, nudity, fetish content, sexualised depictions of anyone, and any character who appears to be a minor in any sexual context; sexual violence; instructions for or glorification of self-harm; real drugs; real weapons or replicas; hate content; real-person content; real-world gore photography.
- Product art and listing text show cover/packaging-style artwork only (no explicit panels, no gore close-ups). Because `public/images/` is served without the guard (see 5), every Vault image must itself be safe for an unauthenticated viewer; the 18+ status comes from the product's classification, not from its artwork.
- Titles are invented, consistent with `docs/slice1b-catalog-content-note.md`.
- Each item carries a `rating` (shown as the card badge) and may carry a `contentAdvisory` string (for example "High-impact fantasy violence; war themes") describing the content, never the audience's age. Both are displayed as authored and neither is validated.
- The word "adult" is never used in a sexual sense in Vault page copy; a test checks the rendered Vault pages.
- **Vault interstitial intro** (replaces the current `introText` in `storefront/app/vault/page.tsx`, which says "rated R18+ or similar"), exactly: "The Collector's Vault sells products that are rated, or likely to be rated, R18+ under the Australian Classification scheme, for example for strong violence, horror or mature themes. This is Class 2 material under Part 9 of the Online Safety Act 2021, and access is restricted to adults." The decline option and the rest of the shared interstitial are unchanged.
- **Demo notice**, shown once on the Vault page (not on each card), exactly: "Titles here are invented for this demonstration and are not officially classified."

The PRD describes the Vault as "R18+ Japanese Games, Uncut Media & Adult Collectibles". This note narrows that: no sexually explicit material and nothing sold as "adult" in the sexual sense.

### 3. Reuse of the storefront (refactor before change)

AGENTS.md: one home for logic, refactor to share rather than copy. Sequence: behaviour-preserving refactors first (tests green, own commits), then Vault content.

- **Data:** `storefront/lib/store/data/vault/catalog.json`, same `CatalogItem` shape plus two optional fields on the shared type, `rating?` and `contentAdvisory?` (store items omit them). Vault ids are prefixed `vault-`. Every item has an explicit `minVerification`.
- **Loader:** `catalog.ts` loads both files and assigns each item a `collection` (`"store"` or `"vault"`) from the file it came from (not stored in JSON, so one fact). `listCatalogItems` and `searchCatalog` take the collection: `/catalog` and the public `/api/catalog/*` routes always ask for `"store"`, so a verified 18+ user never sees Vault items in the main catalog or search. `getCatalogItem(id, ctx)` finds an item in either collection (this is the lookup the cart path uses) and still applies the label gate.
- **Load checks:** the Vault loader does not validate content. A missing, unreadable, invalid-JSON or non-array file fails loudly (the Vault cannot work without it). Each item then gets two structural checks the app depends on: the id is a string starting with `vault-` (the store routes and `isVaultItem` recognise Vault items by that prefix, so an unprefixed item could leak into the Tier 0 store), and `minVerification` is an explicit 18plus label (so an item can never be served below the Vault level; a missing label already fails closed in `isItemAllowed`). An item that is not an object or fails either check is skipped, not fatal: the remaining items still load and a `console.error` with the `[catalog]` prefix names the item index, its id when it is a string, and the reason, never any other field value. A skipped item is in neither collection. If every item is skipped the Vault is empty and an error is logged; nothing throws. The loader does not check `rating`, `description`, `contentAdvisory`, `price`, `name`, `category`, `imageUrl` or id uniqueness.
- **Label:** add `18plus_estimated` to `MinVerificationLabel` and to the hierarchy in `resolveAllowedLabels` (extending `VerificationContext.tier2`), so the data can express the Vault's actual minimum (`VAULT_MIN_LEVEL`, currently `18plus_estimated`). Vault items carry the label equal to that configured minimum. A test asserts the label of every Vault item equals the configured minimum, so raising the config without updating data fails loudly instead of letting view and purchase diverge.
- **Verification context:** `buildVerificationContext()` (today always `{}`, with a TODO to read real claims) becomes async, as a behaviour-preserving first step with its own tests, and builds `tier1`/`tier2` from `resolveVerification`, consulting a threshold only when the requested item needs it (so ordinary cart traffic makes no extra token calls). It stays the only place a context is built; no client input reaches it. This closes the Slice 2 TODO in that file.
- **Pages:** `/vault` (grid) and `/vault/[id]` (detail), both rendered through `renderGatedArea("18plus", copy, content)` using the same `content` render function introduced in Slice 2b, so catalog data is read only after the guard passes. `CatalogCard` and the product detail view become shared components that take a base path (`/catalog` or `/vault`) and show badges when the item has a rating (Decision 5); `AddToCartButton` is reused as is.
- **No Vault API:** Vault listing and detail are read by server components; no `/api/vault/*` route is added. (The PRD's REST routes remain a Slice 3c question.)
- **Images:** `storefront/public/images/vault/`. Each item needs an `imageUrl` (required, no fallback code path, per Slice 1.5 Decision 1). The images are script-generated placeholders, at most 100 KB each, produced by the same committed script as the Community placeholders (`storefront/scripts/generate-placeholder-art.mjs`, SVG rasterised to PNG with the already-installed `sharp`; see `docs/slice2b-design-note.md` Decision 3). They are cover or packaging-style cards, abstract or typographic, in the app's palette with the invented product name, and must be safe for any viewer because `public/` is not behind the gate. Filenames match `vault/catalog.json` exactly, extension included. The owner replaces them later by overwriting the file under the same name and extension; a different extension (for example `.jpeg`) needs the JSON edited, so replacements should be exported as PNG.

  The eight Vault images (600 x 600 PNG; typographic or abstract covers only, with no figures, bodies, faces, gore or suggestive shapes; the generator renders each from this table, using the product title text, simple shapes and the app palette):

  | File | Cover |
  |---|---|
  | `anime-hollowbell-box.png` | Title "Hollowbell Asylum", a bell icon with two arched windows on dark teal |
  | `anime-ashen-crown-box.png` | Title "The Ashen Crown War", a crown outline over ash-grey diagonal bands |
  | `manga-nightlantern-vol1.png` | Title "Nightlantern Detective Vol. 1", a lantern outline on a dark navy field |
  | `manga-thornveil-omnibus.png` | Title "Thornveil Saga Omnibus", wavy lines with small caret marks on dark green |
  | `artbook-gloomwood-creatures.png` | Title "Gloomwood Bestiary", a leafy sprig on dark green (no eyes or creatures, deliberately) |
  | `artbook-ashen-crown.png` | Title "The Art of the Ashen Crown War", a crown in a double gold frame |
  | `game-gloomwood-night.png` | Title "Gloomwood: Long Night", crescent moon over a tree-line silhouette |
  | `game-bladesong-requiem.png` | Title "Bladesong Requiem", a single outline sword over teal wave lines |

  Image conditions (public files are not behind the guard): acceptable only because no Vault image is itself Class 2. No Vault cover has a red or blood-like fill. Every image is cover or packaging-style art safe for an unauthenticated viewer. The tripwire test and the human review by `pokemon-anime-content-specialist` both happen before release, and the human review is the real control. Filenames and alt text carry no classification-sensitive or explicit wording. No Vault image is reused on a Tier 0 page unless it passes the same standard. An image that fails must not be in `public/`.

  The Community rule applies unchanged (`docs/slice2b-design-note.md` Decision 3): one individual file per product image with a stable, descriptive filename (for example `vault-horror-boxset-1.png`), referenced by root-relative path in `vault/catalog.json`; no sprite sheets, no inlined data URIs or base64, and no build-time import, bundling or hashing that changes the URL; replacing a file needs no code or JSON change. Owner-supplied replacements, richer detail fields and the image review tool are specified in `docs/slice3b-2-design-note.md`, which supersedes this paragraph on those points. All Vault placeholders are PNG, 600 x 600 pixels (1:1, matching the catalog card's square image container), at most 100 KB each, so a same-size replacement drops in without layout changes. The generator skips existing files unless run with `--force`, so it never overwrites an image the owner has replaced. A test checks that every referenced file exists with the expected dimensions.

### 4. Cart and checkout: one shared cart, purchase gated server-side

- One cart and one mock checkout for everything. A mixed cart is allowed. No separate Vault cart.
- The gate applies where a Vault item enters the cart and where an order is created, both enforced on the server (never by hiding a button):
  - `POST /api/cart` resolves the item through `getCatalogItem` with the server-built context. An unverified caller (or one below the Vault minimum) gets the existing 404 "not found or not available", indistinguishable from a missing id.
  - `createOrder` re-resolves every line through the same lookup with a fresh context built server-side from the session on each call (no client input, and the cart snapshot is never proof of eligibility); if any line is no longer allowed, it refuses the whole order with a defined error and the confirm route returns 403 pointing to `/vault` (which serves the interstitial). The refusal is neutral and gives no age, estimate or reason beyond access not being confirmed. Its message is exactly: "This order includes items that need an 18+ age check. Please check your access and try again." No outcome appears in URLs or logs. This closes the case of a cart assembled earlier, and the case of a cart carried over from any other path.
- Anonymous (localStorage) carts cannot contain Vault items, because the only way to an add button is through the guarded `/vault` pages, which require a session. The login merge posts through the same gated route regardless.
- `CartItem` snapshots the item's `minVerification`, rating and `contentAdvisory` so the cart and payment views can show the badge without a second lookup (display only, never an eligibility check). No other change to cart or order shapes.
- Purchase copy keeps describing a selfie result as an estimate, never as "verified", and never claims the purchase is age-verified. Production controls (age checks at delivery, real payment controls) are not needed for the demo. Mixed carts and the anonymous-cart refusal are accepted as designed.
- Beyond holding the required claim, a Vault purchase needs no extra checkout prompt. Graded cards and other high-value items that are not age-restricted stay in the main store.

### 5. OSA implications

- Tier 0 stays all-ages: nothing in `/catalog`, search, the home page or the public catalog API can contain Vault items. A test enforces it for a verified 18+ caller.
- The 18+ gate (Part 9 s 108, via the Slice 2a guard) is the Restricted Access System for the Vault's pages and data. Static image files under `public/` are reachable by URL without the guard; this is acceptable only under the image conditions in Decision 3.
- Vault line items appear in the shared cart and payment pages for a verified user, labelled 18+.

### 5a. Badges

Each Vault card shows "R18+" and an advisory line in the form "Consumer advice: <contentAdvisory>" using the stored capitalisation (for example "Consumer advice: Strong horror imagery; dark themes"). The cart and payment pages show "18+" with the same advisory. The advisory describes content, not audience age. Badges never appear on `/catalog`, search, the home page or the public catalog API.

### 6. Tests (minimal, test-first)

1. Catalog: `"store"` collection never contains a `vault-` item for any context (including 18+ verified); `getCatalogItem` for a Vault id returns undefined for no context and for 16+ only, and returns the item at the Vault minimum; every Vault item has an explicit label equal to the configured minimum and an `imageUrl` that exists on disk; ids unique.
2. Loader and separation: the loader serves Vault content exactly as authored (any `rating`, `description` or `contentAdvisory`, or none, is accepted); a non-object item, an id without the `vault-` prefix, or a `minVerification` that is not an 18plus label is skipped with an error log naming the item and reason (no field values) while the other items load, and a skipped item appears in neither the Vault nor the store; an all-skipped file gives an empty Vault plus an error log; an unreadable, malformed or non-array file throws; and no `vault/` image is referenced from a Tier 0 page or the store catalog.
3. Copy: the Vault interstitial intro and the once-per-page demo notice match the exact texts in Decision 2, and the Vault page shows the notice once, not per card.
3a. Guard: `/vault` and `/vault/[id]` do not read the Vault data for an unverified caller (spy), unknown id gives the interstitial; verified plus unknown id gives 404.
4. Cart: `POST /api/cart` with a Vault id returns 404 unauthenticated and when unverified; 201 when verified; a mixed cart works.
5. Orders: `createOrder` refuses a cart containing a Vault line when the context no longer allows it, and succeeds for a mixed cart when it does; the context is built per call from the session (a stale cart snapshot cannot satisfy it); the confirm route maps the refusal to 403 with exactly the refusal message in Decision 4 and nothing about age, estimate or reason, and no outcome in the URL or logs.
6. Public API and badges: `/api/catalog` list, search and by-id never return Vault items; no badge or advisory renders on `/catalog`, search or home; Vault cards render "R18+" and "Consumer advice: ...", and cart and payment render "18+" with the advisory; purchase copy never says "verified" for a selfie result.
7. Extended label hierarchy: `18plus_verified` satisfies `18plus_estimated`; `16plus_*` does not.
8. One e2e: verified user opens `/vault`, adds an item, sees the 18+ badge and advisory in the cart, completes mock checkout.

## Reviews and what each needs

- Release review: `pokemon-anime-content-specialist` viewed all 12 generated PNGs (8 Vault, 4 Community) on 2026-10-23 and all passed: typographic or abstract only; no figures, bodies, faces, gore or suggestive shapes; no real franchise art; on-image titles match the JSON; filenames and alt text benign ("Asylum", "Requiem" and "Long Night" are benign mood words). The human-review release condition is therefore met for the current generated placeholders; any replacement image the owner supplies needs the same check. Two generator fixes requested at that review are made by `storefront-engineer`: the `bladesong-requiem` cover is teal and grey, not red. A test rejects red or blood-like fills on every Vault cover. The build also and the build confirms all eight Vault files exist under `public/images/vault/` and the four Community files under `public/images/community/` and are all-ages and safe for any viewer.
- `pokemon-anime-content-specialist` (has authored `vault/catalog.json`: 8 fictional products): fictional products only, listing text to the content rule; confirms each item is correctly Class 2 (R18+ for violence, horror or themes) and not explicit; specifies the placeholder card for each item.
- `osa-compliance-specialist` (approved with conditions, recorded under Compliance position and Decisions 2 to 5): re-reviews the final copy, the images and the purchase wording at build sign-off.
- `testing-strategist`: turn the test list into the slice test plan and gate it.
- `project-owner`: update `docs/buildPlan.md` Slice 3b.

## Contradictions with existing documents

- PRD Vault description ("Uncut Media & Adult Collectibles") is narrowed by the content rule above; the PRD is not edited, this note supersedes it.
- `docs/buildPlan.md` Slice 3b calls the content "R18+ mock content"; read it as R18+ by violence/horror/themes only, never explicit. `project-owner` to align the wording.
- The built `/vault` minimum is `18plus_estimated` while the catalog label set has only `18plus_verified`; Decision 3 adds the missing label.
- Slice 3b needs the `renderGatedArea` content-function refactor from Slice 2b first. The build plan says 2b and 3b may run in parallel; that holds only after this shared refactor lands.
