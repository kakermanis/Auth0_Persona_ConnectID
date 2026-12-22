# Slice 1.5 — Solution Architect Notes

**Owner:** `solution-architect`. **Scope:** sign-off on the two Slice 1.5 items with real architectural implications only — catalog image field and the mock payment/CIBA seam. This is a lightweight check, not a design note; for the rest of Slice 1.5's scope (pure UI/visual polish) see `docs/buildPlan.md`.

Slice 1.5 is a UI/visual-polish follow-up to the completed, working Tier 0 slice (`storefront/lib/store/{catalog,carts,orders}.ts`, JSON-backed catalog, Auth0 login). Two of the requested items touch the data model and the checkout flow shape rather than pure presentation, so they get a quick decision here before `storefront-engineer` builds against them.

## Decision 1: Catalog Image Field

Add `imageUrl: string` to `CatalogItem` in `storefront/lib/store/types.ts`, as a root-relative path (e.g. `"/images/catalog/book-manga-flamewing-vol1.jpg"`). Image files live under `storefront/public/images/catalog/` — Next.js's standard `public/` directory, serving them as static assets straight from the Node app server, per the human's stated constraint. No CDN, no separate image service.

This is a full data refresh of `catalog.json` (per `docs/implementation/slice1b-catalog-content-note.md`'s existing field set), so every item gets `imageUrl` populated at the same time — make the field **required** on `CatalogItem`, not optional. Do not add a fallback/placeholder-image code path in `catalog.ts`; there is no legitimate state where an item lacks an image, and a silent fallback would just hide a content-authoring mistake instead of surfacing it (consistent with the secure-by-default/fail-visible posture already used for `minVerification` — omissions should be loud, not silently patched over). If `content-specialist` can't source a real image for a given item before this ships, use a placeholder file in the same `public/images/catalog/` path and point `imageUrl` at it explicitly — the type stays required either way.

This is additive to `CatalogItem` and does not change `catalog.ts`'s query/filtering logic, `carts.ts`, or `orders.ts` — `CartItem`'s existing snapshot fields (name, price) are unaffected; no need to snapshot `imageUrl` into cart/order records for this slice.

## Decision 2: Mock Payment Page & CIBA Seam

Insert a distinct route, `/checkout/payment`, between "review cart" and "order created." Concretely, checkout becomes three steps instead of one atomic action:

1. **Cart page** (`storefront/app/cart/page.tsx`) — unchanged content-wise, but its checkout button now navigates to `/checkout/payment` instead of calling `POST /api/checkout` directly.
2. **Mock payment/confirmation page** (`storefront/app/checkout/payment/page.tsx`) — new. Today this does an immediate mock "approve": a confirm button (preferred over an auto-proceeding delay, so the seam visibly requires an explicit user action, matching what a real CIBA approval-on-a-second-device step would require). On confirm, it calls a new `POST /api/checkout/confirm` route, which is the only thing that calls `createOrder(userId)`.
3. **Order created** — same as today: order returned, cart cleared (still inside `createOrder`, per existing `orders.ts` behavior), and the user is routed to whatever "order complete" view already exists.

`createOrder()` itself in `orders.ts` does **not** change signature or behavior — it stays a plain `createOrder(userId)` that reads-and-clears the cart. What moves is *when* it's called: only from the new confirm step, never from the cart page directly. `POST /api/checkout` (the current route) is retired/replaced by `POST /api/checkout/confirm`, called only after the mock payment page's approval action — do not keep the old route as a second path to `createOrder`, or the seam is bypassed.

This is deliberately structured so that a future CIBA integration replaces only the inside of the mock payment page's "approve" step (an out-of-band push + poll against Auth0, ending in the same confirm call to `/api/checkout/confirm`) — the pages before (`cart`) and after (order-created) it, and `orders.ts` itself, do not change when that happens. No real CIBA client, polling loop, or Auth0 CIBA grant configuration is built in this slice — just this route/step boundary.

## Decision 3: Cart-Before-Login & Post-Login Redirect

### Cart-Before-Login Behavior: Anonymous Cart in localStorage, Merge on Login

**Decision:** "Add to Cart" works immediately without login, storing items in an anonymous client-side cart backed by `localStorage`. When a user logs in, the app automatically detects the non-empty local cart and merges its contents into the authenticated server-side cart (via the existing `addToCart` API for each item). The merge is triggered client-side on page load (or whenever the auth state changes) via a utility hook, and the local cart is then cleared.

**Architectural shape:** This preserves the per-`userId`, server-side cart model in `docs/solutionArchitecture.md` Principle 3 and `carts.ts` for authenticated users — no changes to `carts.ts`, `orders.ts`, or the existing API routes. It adds a *separate*, client-side-only anonymous cart mode (localStorage key: `kitsune_anonymous_cart`, stored as a JSON array of `{ catalogItemId: string; quantity: number }` objects) that exists only in the browser, is never persisted server-side, and is never attributed to any `userId`. Both modes are present simultaneously post-login only until the merge completes; after the merge, the app uses only the authenticated cart going forward (same as before). The implementation does not add a second persistent store, an anonymous cart table in the backend, or a session-scoped keying mechanism — it is a small client-side buffer unified behind a shared interface.

**Merge mechanism and timing:**
- **Trigger:** On app load (or any page navigation where the auth state is checked), a client-side effect evaluates: "Am I now authenticated AND is localStorage non-empty?"
- **Execution:** If true, iterate through each `{ catalogItemId, quantity }` in the local cart and call the existing `POST /api/cart` route once per item, passing `{ catalogItemId, quantity }`. The API already implements `addToCart(userId, item)`, which appends to the user's server-side cart per `docs/implementation/slice1a-design-note.md` (append/sum-style behavior). No merge conflict is possible: even if the item already exists in the server cart, the API's append semantics mean the quantities sum (e.g., local cart has 2, server cart has 3, result is 5).
- **Completion:** After all items are added via the API, clear the local localStorage key. If any API call fails, do not clear localStorage (let the user retry on the next navigation, or prompt for manual retry).
- **Location:** Implement this as a client-side utility hook (e.g., `storefront/lib/hooks/useAnonymousCartMerge.ts` or similar, called from a root layout or top-level page component) that runs on mount and whenever the auth state changes. This hook is transparent to `CatalogCard.tsx`, `AddToCartButton.tsx`, and `CartView.tsx`.

**UI implications and code paths:** The "Add to Cart" button now has a unified interface that the components never need to branch on. Implement a `useCart()` hook (or similar abstraction) that checks the auth state and delegates transparently:
- If logged in: call the existing `POST /api/cart` API immediately.
- If not logged in: append to localStorage immediately (no network call, instant response).
- The component (e.g., `AddToCartButton.tsx`) always calls `useCart().addToCart(catalogItemId, quantity)` with the same signature regardless of auth state. The hook handles both cases.
- Example structure for the cart module/hook:
  ```typescript
  // lib/hooks/useCart.ts (or lib/store/useCart.ts)
  export function useCart() {
    const { user } = useUser(); // Auth0 Next.js SDK
    const router = useRouter();
    
    return {
      addToCart: async (catalogItemId: string, quantity: number) => {
        if (user) {
          // Authenticated: call API
          return fetch('/api/cart', {
            method: 'POST',
            body: JSON.stringify({ catalogItemId, quantity }),
          });
        } else {
          // Anonymous: append to localStorage
          const local = JSON.parse(localStorage.getItem('kitsune_anonymous_cart') || '[]');
          const existing = local.find((item) => item.catalogItemId === catalogItemId);
          if (existing) {
            existing.quantity += quantity;
          } else {
            local.push({ catalogItemId, quantity });
          }
          localStorage.setItem('kitsune_anonymous_cart', JSON.stringify(local));
        }
      },
      // ... getCart(), etc. similarly abstracted
    };
  }
  ```
- `CatalogCard.tsx` and `AddToCartButton.tsx` call `useCart().addToCart()` without needing to know which mode they're in.
- `CartView.tsx` similarly calls a shared `useCart().getCart()` that resolves to either the server cart (if logged in) or localStorage (if anonymous).

**Quantity conflict resolution:** When merging, if an item already exists in the authenticated cart, `carts.ts`'s existing append semantics mean the quantities sum. This is consistent with the append-only model and requires no special conflict logic.

**Reversal of prior decision:** This reverses the earlier "no code change needed" conclusion in the previous iteration of this decision. The cart UI/logic now requires real implementation work:
1. A small localStorage-backed cart mode (for anonymous users).
2. A `useCart()` hook that abstracts over both modes.
3. A client-side merge-on-login effect that triggers after authentication.

None of these are complex, but they represent nontrivial addition, not a revert-to-nothing. The server-side cart (`carts.ts`, `orders.ts`, the API routes) remains unchanged and continues to handle only authenticated per-`userId` state.

### Post-Login Redirect: Return User to Originating Page

**Decision:** When a user clicks "Sign in" from any page (currently from `AccountDropdown.tsx`, `AddToCartButton.tsx`, `CatalogCard.tsx`, or `PaymentView.tsx`), they should be returned to that originating page after successful authentication, rather than to a fixed landing page like home.

**Verified mechanism:** Auth0 SDK v4.29.0 (`@auth0/nextjs-auth0` v4.29.0, currently installed) supports `returnTo` as a query parameter on the `/auth/login` route. The SDK extracts it from query params, stores it in transaction state, and uses it to redirect after the OAuth callback completes.

**Verification sources:**
- `node_modules/@auth0/nextjs-auth0/dist/types/authorize.d.ts` — `StartInteractiveLoginOptions` interface, line 9: `returnTo?: string` with JSDoc "The URL to redirect to after a successful login"
- `node_modules/@auth0/nextjs-auth0/dist/server/auth-client.js` — `handleLogin()` method: extracts `returnTo` from `searchParams` and passes it to `startInteractiveLogin()` with comment "do not pass returnTo as part of authorizationParameters / returnTo should only be used in txn state"
- Auth0 Next.js framework reference (`references/framework-nextjs/index.md`, Common Patterns section, lines 265 & 274): documents both static and programmatic patterns for returnTo

**How to construct login links:** Pass `returnTo` as a query parameter to the `/auth/login` route. The route is `/auth/login` (not `/api/auth/login` — the SDK serves this at `/auth/login` via `proxy.ts`/`middleware.ts`).

**Concrete implementation for `AccountDropdown.tsx`, `AddToCartButton.tsx`, `CatalogCard.tsx`, and `PaymentView.tsx`:**

For static links:
```typescript
<a href={`/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>
  Sign in
</a>
```

For programmatic navigation (e.g., in `onClick` handlers):
```typescript
const router = useRouter();
const handleLogin = () => {
  router.push(`/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`);
};
```

- Ensure the `returnTo` value is URI-encoded via `encodeURIComponent()` to safely handle slashes and special characters.
- The mechanism works across all pages (`/catalog`, `/catalog/[id]`, `/cart`, `/checkout/payment`, etc.) because the current pathname is captured at runtime.
- No Auth0 tenant configuration required — this is built-in to the SDK.

**Why this works:** After the OAuth callback, the SDK's `handleCallback()` method retrieves the stored `returnTo` value from transaction state and redirects the browser to it. This is standard OAuth 2.1 post-login-redirect behavior; no custom code is required beyond constructing the login URL with the `returnTo` parameter.
