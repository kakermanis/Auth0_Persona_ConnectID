"use client";

/**
 * storefront/components/IdentityInspector.tsx
 *
 * Header slide-out panel showing the signed-in user's own real token facts
 * from GET /api/identity (docs/implementation/slice2a-design-note.md Decision 8). When logged
 * out it makes no request and shows the Claims card with every level not held.
 * Informational only; never decides access. Fetches when the panel opens
 * and again when the window regains focus while open; never while closed.
 * Content rendering lives in IdentityPanelContent.tsx.
 */
import { useCallback, useEffect, useState } from "react";
import { ChevronLeftIcon, ShieldIcon } from "./icons";
import { IdentityPanelContent, type InspectorState } from "./IdentityPanelContent";
import { loadIdentity } from "@/lib/auth/identityClient";

export function IdentityInspector({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<InspectorState>({ kind: "loading" });
  const shownState: InspectorState = isLoggedIn ? state : { kind: "signed_out" };

  const refresh = useCallback(async () => {
    const next = await loadIdentity();
    setState(next);
  }, []);

  useEffect(() => {
    if (!isOpen || !isLoggedIn) {
      console.log(`[debug] inspector: not fetching open=${isOpen} loggedIn=${isLoggedIn}`);
      return;
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
    };
  }, [isOpen, isLoggedIn, refresh]);

  function retry() {
    setState({ kind: "loading" });
    refresh();
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Toggle identity inspector"
        title="Identity Inspector"
        className="p-2 rounded hover:opacity-70 transition-opacity"
      >
        <ShieldIcon className="w-5 h-5" />
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 transition-opacity"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <div
        className={`fixed right-0 top-0 bottom-0 w-96 bg-[var(--bg-surface)] border-l border-[var(--border-color)] shadow-lg transform transition-transform duration-300 ease-in-out z-50 overflow-y-auto ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Identity Inspector</h2>
            <button
              onClick={() => setIsOpen(false)}
              aria-label="Close inspector"
              className="p-1 hover:opacity-70 transition-opacity"
            >
              <ChevronLeftIcon className="w-5 h-5" />
            </button>
          </div>
          {isOpen && <IdentityPanelContent state={shownState} onRetry={retry} />}
        </div>
      </div>
    </>
  );
}
