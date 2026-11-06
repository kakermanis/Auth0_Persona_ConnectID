# Slice 3b-2 Design Note: Richer Vault Pages and Owner-Supplied Images

**Owner:** `solution-architect` (facilitating `pokemon-anime-content-specialist`, `osa-compliance-specialist`, `storefront-engineer`, `testing-strategist`). **Scope:** the optional detail fields on Vault items, the richer `/vault` and `/vault/[id]` layout, the image contract and review tool for owner-supplied art, and the authoring and review sequence. **Must NOT contain:** the content rule, compliance conditions, gate or cart mechanics (see `docs/slice3b-design-note.md`, which this note extends and which wins on any conflict about the content rule), or sequencing and status (see `docs/buildPlan.md`). A separate file because `slice3b-design-note.md` is already about 20 KB and this is a self-contained follow-on.

**Status:** Design proposed; owner questions below are open (each has a default). Nothing here changes the gate, the cart, the order re-check or the 18+ labelling.

## Framing

Concept demo, never production, nothing persisted. Everything is static JSON and static files, rendered by server components after the guard. No new API routes, no client state beyond what exists, no HTML or markdown rendering.

## Decisions

### 1. Schema: one optional `detail` object per Vault item

A single optional nested object on the Vault item (not flat fields), so one validator function owns it, Tier 0 items cannot accidentally carry it, and the existing 8 items stay valid unchanged. `CatalogItem` gains `detail?: VaultDetail`. The store loader rejects a store item that has `detail` (loud failure), so "Tier 0 never carries a Vault field" is enforced at load, not only by the renderer.

| Field | Type | Bounds |
|---|---|---|
| `detail.tagline` | string | 1 to 90 chars |
| `detail.about` | string[] (paragraphs, i.e. `descriptionLong`) | 1 to 4 items, each 1 to 400 chars |
| `detail.whatsIncluded` | string[] | 1 to 8 items, each 1 to 80 chars |
| `detail.specs` | `{label, value}[]` | 1 to 8 items; `label` must be from a closed list (below); `value` 1 to 60 chars |
| `detail.gallery` | `{src, alt}[]` (extra images only; the main image stays `imageUrl`) | 0 to 3 items; `src` under `/images/vault/`, ending `.png` (or `.jpg`/`.jpeg`), the file must exist; `alt` 1 to 100 chars |
| `detail.advisoryDetail` | string | 1 to 160 chars; one sentence saying what the content is, never the audience's age |

Closed spec labels (single home next to `CONTENT_ADVISORY_PHRASES`, mirroring that closed-vocabulary pattern): Format, Discs, Episodes, Runtime, Volumes, Pages, Binding, Language, Edition, Platform, Released, Publisher. Release year and publisher are invented facts (invented publisher names only; no real publisher, platform brand or franchise). Duplicate labels in one item are rejected.

Plain text only. Validator rejects any string containing `<`, `>`, control characters or `http`, so there is no markup or link to render. Rendering is React text nodes only (no `dangerouslySetInnerHTML`), covered by a source test as for Community replies.

**Strings the tripwire scans** (extending the existing `EXPLICIT` regex test in `lib/store/vaultCatalog.test.ts`, same regex, same allowed-vocabulary sanity test): `tagline`, every `about` paragraph, every `whatsIncluded` entry, every spec `value`, every gallery `alt`, every gallery `src` basename, `advisoryDetail`, plus the existing name, description, advisory, category and `imageUrl` basename. It must still not flag "violence", "horror", "mature", "high-impact" or "dark". Known false-positive risk to tell the author: the regex contains `strip\w*` and `sex`, so words such as "comic strip" or "stripped" trip it; the author rephrases (a loud failure here is the desired behaviour).

**Interaction with existing rules.** `description` stays the short card text and still must begin "Likely R18+." (checked by the existing validator); `about` paragraphs do not repeat the prefix because the detail page always renders `description` first, directly under the badge. The "not officially classified" notice stays the one constant `VAULT_DEMO_NOTICE`; it is shown once on `/vault` (unchanged) and once on `/vault/[id]` (new, at the foot of the page), never per section. Longer text must not assert a real classification (no "Rated R18+", no classifier names); the validator adds one check: no `detail` string matches `/\brated\b/i`.

### 2. Layout

**Detail page `/vault/[id]`.** `ProductDetail` stays a single column and its Tier 0 markup is unchanged; it gains one optional `children` slot rendered after `AddToCartButton`. The Vault page passes a new `VaultDetailSections` server component as children. This is deliberately not a two-column redesign (that would restyle Tier 0 pages for no demo value). Order top to bottom: back link, name, image, badge and advisory (`ContentBadge`, unchanged), `description`, price, Add to cart (all as today, so the badge, advisory and AddToCart stay above the fold), then in the children: the `tagline` (one line, secondary text colour), About (`about` paragraphs), What's included (bulleted), Details (a `dl` of specs, two columns from `sm`, one column on mobile), Consumer advice detail (`advisoryDetail`, below the existing advisory line), More images (only if `gallery` is non-empty), and the demo notice. A section renders only if its field exists, so a bare item looks exactly as today.

Gallery behaviour: no JS, no lightbox. Extra images are shown in a grid below (1 column on mobile, 3 from `sm`), each in the same square container (`aspect-square`, `object-contain`, `bg-[var(--bg-primary)]`), `next/image`, alt from the data. Styling uses the existing CSS variables (`--bg-primary`, `--text-secondary`) and the existing Tailwind patterns; no new tokens.

**Landing page `/vault`.** Add: (a) a short editorial intro paragraph, a constant in `app/vault/vaultCopy.ts` (written by the content specialist, non-sexual, about collecting dark-fantasy, horror and crime releases; never says "adult" in a sexual sense; reviewed by compliance); (b) category chips: plain in-page anchor links (`#anime-box-sets` etc.), no client JS, no filtering state; (c) the items grouped into one section per category in a fixed order, each with an `h2` display name and a one-line blurb, rendered with the existing `ProductCard` grid; a category with no items is omitted; (d) the demo notice once, as today. Category display names and blurbs live in `vaultCopy.ts` (single home; the JSON keeps the slug). No featured item (YAGNI; the grid of 8 is small). Tier 0 pages do not import `vaultCopy.ts`, `VaultDetailSections` or read `detail`.

### 3. Images

**Contract** (single home: a small `scripts/vault-image-rules.mjs` exporting the constants, imported by the generator, the review tool and the dimension test, so the numbers are stated once): PNG, 600 x 600 px, 1:1, at most 250 KB (raised from 100 KB because real art compresses worse than the flat placeholders; `next/image` still serves optimised sizes; owner decision 1 below). Overwrite the file in `storefront/public/images/vault/` under the same filename and extension, so no JSON or code changes. A gallery file is the same contract.

Edge cases, all caught by the review tool and the dimension test rather than tolerated silently: non-square files fail (the container would letterbox with `object-contain`); larger dimensions fail (export at 600 x 600; no resizing in the app); over-size files fail with the size shown; a JPEG saved with a `.png` name fails (format is detected from the bytes, not the extension). A JPEG is legitimate only as `.jpg`/`.jpeg` with `imageUrl` (and any `gallery.src`) edited in the data file; the loader allows `.png`, `.jpg` and `.jpeg` under `/images/vault/` and nothing else. Recommendation: export as PNG; the JPEG route exists but is not the painless one.

**Gallery naming.** Individual files, stable names derived from the main file: `<main-stem>-2.png`, `<main-stem>-3.png`, `<main-stem>-4.png` (for example `anime-hollowbell-box-2.png`). No sprite sheets, base64 or hashed URLs (the Community rule applies unchanged). Initially no gallery entries exist; the owner adds a file and one `gallery` entry (the content specialist supplies the alt text) when he has the art.

**Generator.** `scripts/generate-placeholder-art.mjs` already skips existing files. Add: `--force` on Vault output requires `--only=<filename>`, so a bare `--force` can never overwrite his art. The generator does not produce gallery images. Existing test (skip-existing) stays.

**Review tool.** A committed script `storefront/scripts/check-vault-images.mjs` (uses `sharp`, same as the generator; note `sharp` is a transitive dependency of `next` and not declared in `package.json`, so declare it in `devDependencies` as part of this slice, owner decision not needed). It reads `vault/catalog.json`, and for every `imageUrl` and `gallery.src` it prints a table: file, item, format (from bytes), width x height, KB, and PASS or FAIL against the contract; missing referenced files are FAIL, unreferenced files in the folder are WARN, explicit-term filenames are FAIL. It writes a labelled contact sheet (all images tiled with filenames) to `storefront/.review/vault-contact-sheet.png`, outside `public/` and gitignored so it is never served, and finishes with a fixed line "Safety review is human: send the contact sheet to pokemon-anime-content-specialist". It never writes into `public/` and never judges content.

**Review record (owner decision 2).** To make "reviewed before release" a gate rather than a sentence, the content specialist, after viewing each image, records it in `storefront/lib/store/data/vault/images-reviewed.json` (filename to sha256 plus review date), via `check-vault-images.mjs --record <file>`. `npm run check:vault-images` fails if any Vault image's hash is not in the file (a replaced image therefore needs a fresh review). This runs as a pre-release check, not inside the default unit test run, so the owner can iterate locally without red tests.

### 4. Content authoring plan

- `pokemon-anime-content-specialist` writes `detail` for all 8 items and the `/vault` intro paragraph, category blurbs and gallery alt text, tiers each as R18+ for violence, horror or themes only, and updates `imageUrl` only if the owner changes an extension. Conventions by category: anime-box-sets (Format Blu-ray, Discs, Episodes, Runtime, Language "Japanese audio, English subtitles", Edition; includes list: discs, art cards, booklet, slipcase, extras); manga (Volumes, Pages, Binding, Format, Language, Edition; includes: volume, slipcase, fold-out cover, bonus booklet); art-books (Pages, Binding, Format, Language, Edition; includes: book, slipcase, print inserts); games (Platform "Home console, physical edition", Edition, Language, Released; includes: disc, case, art book, soundtrack disc, map). Invented titles, publishers, years only; no real franchise, brand, platform or person.
- Non-sexual rules for all new text: the existing content rule applies verbatim; additionally no body descriptions, no romance or relationship framing, no characters described by age or appearance, no "adult" except where a Tier-0-safe phrase is needed (prefer to avoid), violence and horror described at the level of mood and setting, not gore detail.
- Sequence: (1) content specialist authors and tiers the text and flags nothing sexual; (2) `osa-compliance-specialist` reviews the field rules (Decision 1), the new text, the intro paragraph, and the placement of the demo notice on the detail page (a placement change, not a wording change); (3) `testing-strategist` updates `docs/slice2b-3b-test-plan.md` and the test list below; (4) `storefront-engineer` builds test-first; (5) the owner supplies images, runs the review tool, the content specialist views the contact sheet and records the review; (6) joint sign-off (`solution-architect` and `osa-compliance-specialist`); (7) `project-owner` updates `docs/buildPlan.md` (Slice 3b-2 row and status), `solution-architect` promotes only durable principles to `docs/solutionArchitecture.md`.

### 5. Tests (test-first) and what stays unchanged

New: (1) validator accepts a fully populated item and an item with no `detail`; rejects each bound violation, an unknown spec label, duplicate labels, `<`, `>`, `http`, "rated", a gallery `src` outside `/images/vault/`, a missing gallery file; (2) store loader rejects a store item carrying `detail`; (3) tripwire runs over every new string and its sanity test still passes for the allowed vocabulary; (4) `VaultDetailSections` renders each section only when its field exists, in the order above, as plain text (source test: no `dangerouslySetInnerHTML`); (5) `/vault/[id]` renders the demo notice once and the badge, advisory and AddToCart still render; (6) `/vault` renders the intro once, one section per non-empty category in fixed order, chips link to existing anchors; (7) Tier 0 isolation: `/catalog`, `/catalog/[id]`, home and cart sources do not import `vaultCopy`, `VaultDetailSections` or read `.detail`, and a store item renders byte-identical to today; (8) image dimension test uses the shared rules constants (600 x 600, PNG, 250 KB, every referenced and gallery file exists); (9) review-tool unit test on fixture images (square PNG pass; non-square, oversized, JPEG-named-png, missing file fail) and a test that the contact sheet path is outside `public/`; (10) generator: bare `--force` on Vault output is refused, `--force --only=` overwrites one file.

Unchanged: guard-before-read (spy tests for `/vault` and `/vault/[id]`, including unknown id), collection isolation, `getCatalogItem` label gating, cart add 404/201 behaviour, order re-check at confirm, the interstitial text, the 18+ cart and payment labelling, the `Likely R18+.` prefix, the closed advisory vocabulary, `minVerification` equals the configured level.

### 6. Possible later step

More products are not planned here. Adding items later needs only new JSON entries (with `detail`) and image files under the same contract and review.

## Open owner questions (recommended defaults)

1. Raise the Vault image cap from 100 KB to 250 KB? Default: yes.
2. Require the recorded image review (hash manifest) as a pre-release check? Default: yes (separate command, not in the default test run).
3. Supply real gallery images now, or ship with none and add later? Default: none now; the layout is covered by fixture tests.
4. Show the demo notice on each detail page as well as `/vault`? Default: yes, once per page.

## Contradictions with existing documents

- `docs/slice3b-design-note.md` Decision 3 says Vault placeholders are "PNG (JPEG acceptable for replacements)" and, a few lines earlier, that replacements "should be exported as PNG" and a different extension needs the JSON edited. This note settles it: PNG by default, JPEG only via a data-file edit; the Slice 3b note's image paragraph is updated to point here.
- Slice 3b says images are at most 100 KB and the Community placeholders keep that cap; only the Vault cap changes (if question 1 is accepted), so the shared `MAX_BYTES` in the generator becomes a per-collection constant in `scripts/vault-image-rules.mjs`. `docs/slice2b-3b-test-plan.md` section 1 (Community: 100 KB) is unaffected; its section 2 needs the new numbers.
- `app/vault/page.tsx` contains a `console.log("[debug] vault grid ...")` that should be removed in this slice.
