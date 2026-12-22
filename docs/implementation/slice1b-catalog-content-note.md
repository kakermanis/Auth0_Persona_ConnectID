# Slice 1b Catalog Content Note

**Owner:** `pokemon-anime-content-specialist`. **Scope:** authenticity and tiering sign-off for the Slice 1b catalog content authored into `storefront/lib/store/data/catalog.json`. Not an architecture or code document — see `docs/implementation/slice1a-design-note.md` for the data-shape decisions this content conforms to.

## What was authored

18 Tier 0 (all-ages) catalog items, all invented-but-authentic-sounding products in the style of real Pokémon/Anime collector merchandise (no verbatim trademarked product names used):

| Category | Count | Items |
| :--- | :--- | :--- |
| `books` | 6 | 2 manga volumes, 2 artbooks, 1 strategy guide, 1 encyclopedia/compendium |
| `plushies` | 7 | Starter-style plushies (sleeping/standing/sitting poses), a mega-size plushie, a mascot classic, and a mini clip-on |
| `boosterPacks` | 5 | Trading-card booster packs referencing real fandom conventions (holo rares, reverse-holo, secret rares, Elite Trainer Box restock singles, oversized jumbo promos) |

**Total: 18 items.**

## Tiering convention used (agreed per the design note)

Per `docs/implementation/slice1a-design-note.md`'s Catalog data decision, the design note leaves the *exact* omitted-vs-explicit convention for `catalog.json` to be agreed between `storefront-engineer` and `pokemon-anime-content-specialist`, so that "explicitly Tier 0" and "forgot to label it" stay distinguishable. The convention adopted for Slice 1b content:

- Every item **explicitly** carries a `minVerification` field.
- Genuine Tier 0 items (all of them, in this slice) use the literal value **`"none"`** — a deliberate, self-documenting marker meaning "no verification required," never the *absence* of the field.
- No item in this file omits `minVerification` or relies on any default. This was a deliberate authoring choice, not an oversight, per the design note's instruction that a Tier-0-intended item's label must be an explicit authoring step.

This keeps the secure-by-default rule intact and unambiguous: `catalog.ts`'s fallback (missing/unrecognized label → most restrictive, `18plus_verified`) never fires for any item in this file, because none is missing a label. `storefront-engineer` should treat `"none"` as the fourth recognized literal (alongside `18plus_verified`, `16plus_verified`, `16plus_estimated`) meaning "no claim required," and continue defaulting any *other* missing/unrecognized value to `18plus_verified`.

## Tiering confirmation (sign-off)

I confirm that all 18 items in `storefront/lib/store/data/catalog.json` are correctly and explicitly classified as Tier 0 (`minVerification: "none"`) per the PRD §1/§4.2 tier definitions and the Slice 1a design note's labeling convention:

- No item contains, depicts, or references R18+/Class 2 material (OSA Part 9, s 107/108) — nothing borderline was placed here for convenience.
- No item requires or implies 16+ social/community context (Part 4A, s 63C/63D) — this file contains only retail catalog items (books, plushies, booster packs), no community/social content, per scope.
- Nothing is over-classified into a higher tier than needed — all content is genuinely all-ages retail merchandise.
- No item was authored with a missing `minVerification` field; every item's Tier 0 status is an explicit, deliberate label, not a silent default.

Out of scope for this file (belongs to future slices, not authored here): Tier 1 community/social content, Tier 2 Vault/R18+ content.
