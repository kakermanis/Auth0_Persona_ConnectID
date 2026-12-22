# Slice 3b-2 Design Note: Owner-Supplied Vault Images

**Owner:** `solution-architect` (facilitating `pokemon-anime-content-specialist`, `osa-compliance-specialist`, `storefront-engineer`, `testing-strategist`). **Scope:** how owner-supplied art replaces the generated Vault placeholders, and which richer-Vault-page ideas are deferred. **Must NOT contain:** the content rule, compliance conditions, gate or cart mechanics (see `docs/implementation/slice3b-design-note.md`, which wins on any conflict about the content rule and holds the image paths and filename rules), or sequencing and status (see `docs/buildPlan.md`).

**Status:** Resolved. The owner replaced the Vault cover images with their own art and kept the Vault pages as built in Slice 3b. The richer-page and image-tooling design (the `detail` fields, richer `/vault` and `/vault/[id]` pages, image-review tooling) is deferred: not yet built.

## What is in place

- **Images.** All eight Vault covers are the owner's own `.jpeg` files under `storefront/public/images/vault/`, and `imageUrl` in `storefront/lib/store/data/vault/catalog.json` names them with the `.jpeg` extension. The owner's files are the source of truth: no size, dimension or format contract is enforced on them (they are about 2.5 to 3 MB each). The path, extension and filename rules are in `docs/implementation/slice3b-design-note.md` (Images).
- **Loader and tests.** The catalogue loader does not validate or filter Vault content; it only loads the file, skipping and logging any item with a bad id prefix or a non-18+ `minVerification` label. The tests check that each `imageUrl` exists on disk, that no Vault image is referenced from Tier 0 pages, and the label and isolation rules, not dimensions, size or content. Details are in `docs/implementation/slice3b-design-note.md` and `docs/implementation/slice2b-3b-test-plan.md`.
- **Generator.** `storefront/scripts/generate-placeholder-art.mjs` still exists only to produce missing placeholders. It skips any file that already exists unless run with `--force`.
- **Pages.** `/vault` is the single grid and `/vault/[id]` uses the shared `ProductDetail`, both behind the same guard, unchanged from Slice 3b.
- **Image safety.** Public image files are not behind the gate, so every owner-supplied image must be safe for any viewer. This is the owner's responsibility and is checked by human review, not by code; the review standard is in `docs/implementation/slice3b-design-note.md`.

## Deferred, not yet built

These were designed and are deferred in favour of the owner's simpler approach. None exists in the code yet.

- A `detail` object per Vault item (tagline, about, what's included, specs, gallery, advisory detail) and its validator.
- A richer `/vault` landing page (intro, category chips, grouped sections) and a richer `/vault/[id]` layout.
- A 600 x 600 PNG, 250 KB image contract with a review tool, contact sheet and recorded-review hash manifest.
- A guard so a bare `--force` cannot overwrite owner art.

Adding any of these later would start from a new proposal, not from this note.
