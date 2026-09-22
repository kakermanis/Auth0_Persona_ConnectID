"use client";

/**
 * storefront/components/IdentityInspector.tsx
 *
 * Slide-out debug/demo panel showing illustrative (mocked, hardcoded)
 * identity/authorization state for the current OSA use case.
 *
 * This is a CONCEPT PREVIEW — not integrated with real Auth0 session data.
 * Used to demonstrate what the underlying identity claims *would* look like
 * for the OSA design (from docs/slice2a-design-note.md and docs/solutionArchitecture.md).
 *
 * Contains hardcoded example states (anonymous, 16+ estimated, 16+ verified, 18+ verified)
 * to show progressive access tiers visually.
 */

import { useState } from "react";
import { ChevronLeftIcon, ShieldIcon } from "./icons";

type VerificationTier = "none" | "16plus_estimated" | "16plus_verified" | "18plus_verified";

interface SessionState {
  tier: VerificationTier;
  sub?: string;
  scope?: string;
  customClaims?: Record<string, unknown>;
}

const EXAMPLE_STATES: Record<VerificationTier, SessionState> = {
  none: {
    tier: "none",
    sub: undefined,
    scope: undefined,
    customClaims: {},
  },
  "16plus_estimated": {
    tier: "16plus_estimated",
    sub: "auth0|user-12345",
    scope: "read:community_lounge write:community_lounge",
    customClaims: {
      "https://claims.kitsunekollective.demo/osa/acr":
        "urn:kitsunekollective:au:osa:2021:part4a:16plus:estimated",
      "https://claims.kitsunekollective.demo/osa/amr": ["facliv"],
      "https://claims.kitsunekollective.demo/osa/claims": {
        "16plus_estimated": true,
        "16plus_verified": false,
        "18plus_verified": false,
      },
      "https://claims.kitsunekollective.demo/osa/verification": {
        "16plus_estimated": {
          trust_framework: "au_osa_2021_part4a",
          time: new Date().toISOString(),
          method: "persona_facial",
          provider: "persona",
        },
        "16plus_verified": null,
        "18plus_verified": null,
      },
    },
  },
  "16plus_verified": {
    tier: "16plus_verified",
    sub: "auth0|user-12345",
    scope: "read:community_lounge write:community_lounge",
    customClaims: {
      "https://claims.kitsunekollective.demo/osa/acr":
        "urn:kitsunekollective:au:osa:2021:part4a:16plus:verified",
      "https://claims.kitsunekollective.demo/osa/amr": ["facliv", "docv"],
      "https://claims.kitsunekollective.demo/osa/claims": {
        "16plus_estimated": true,
        "16plus_verified": true,
        "18plus_verified": false,
      },
      "https://claims.kitsunekollective.demo/osa/verification": {
        "16plus_estimated": {
          trust_framework: "au_osa_2021_part4a",
          time: new Date().toISOString(),
          method: "persona_facial",
          provider: "persona",
        },
        "16plus_verified": {
          trust_framework: "au_osa_2021_part4a",
          time: new Date().toISOString(),
          method: "persona_facial_document",
          provider: "persona",
        },
        "18plus_verified": null,
      },
    },
  },
  "18plus_verified": {
    tier: "18plus_verified",
    sub: "auth0|user-12345",
    scope: "read:community_lounge write:community_lounge access:collectors_vault",
    customClaims: {
      "https://claims.kitsunekollective.demo/osa/acr":
        "urn:kitsunekollective:au:osa:2021:part9:18plus:verified",
      "https://claims.kitsunekollective.demo/osa/amr": ["facliv", "docv"],
      "https://claims.kitsunekollective.demo/osa/claims": {
        "16plus_estimated": true,
        "16plus_verified": true,
        "18plus_verified": true,
      },
      "https://claims.kitsunekollective.demo/osa/verification": {
        "16plus_estimated": {
          trust_framework: "au_osa_2021_part4a",
          time: new Date().toISOString(),
          method: "persona_facial",
          provider: "persona",
        },
        "16plus_verified": {
          trust_framework: "au_osa_2021_part4a",
          time: new Date().toISOString(),
          method: "persona_facial_document",
          provider: "persona",
        },
        "18plus_verified": {
          trust_framework: "au_osa_2021_part9",
          time: new Date().toISOString(),
          method: "persona_facial_document",
          provider: "persona",
        },
      },
    },
  },
};

const TIER_LABELS: Record<VerificationTier, string> = {
  none: "Anonymous / No Verification",
  "16plus_estimated": "16+ Estimated (Persona Facial)",
  "16plus_verified": "16+ Verified (Document + Facial)",
  "18plus_verified": "18+ Verified (High Assurance)",
};

export function IdentityInspector() {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedTier, setSelectedTier] = useState<VerificationTier>("16plus_estimated");

  const currentState = EXAMPLE_STATES[selectedTier];

  const handleTierChange = (newTier: VerificationTier) => {
    setSelectedTier(newTier);
  };

  return (
    <>
      {/* Toggle button in header */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Toggle identity inspector"
        title="Identity Inspector (Concept Preview)"
        className="p-2 rounded hover:opacity-70 transition-opacity"
      >
        <ShieldIcon className="w-5 h-5" />
      </button>

      {/* Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 transition-opacity"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Slide-out panel */}
      <div
        className={`fixed right-0 top-0 bottom-0 w-96 bg-[var(--bg-surface)] border-l border-[var(--border-color)] shadow-lg transform transition-transform duration-300 ease-in-out z-50 overflow-y-auto ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="p-6 space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Identity Inspector</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Concept Preview • Illustrative Data
              </p>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              aria-label="Close inspector"
              className="p-1 hover:opacity-70 transition-opacity"
            >
              <ChevronLeftIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Tier selector */}
          <div className="space-y-3">
            <label className="block text-sm font-medium">Current Session (Select Example):</label>
            <div className="space-y-2">
              {(Object.keys(EXAMPLE_STATES) as VerificationTier[]).map((tier) => (
                <label key={tier} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="tier"
                    value={tier}
                    checked={selectedTier === tier}
                    onChange={() => handleTierChange(tier)}
                    className="w-4 h-4"
                  />
                  <span className="text-sm">{TIER_LABELS[tier]}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Session state display */}
          <div className="space-y-3">
            {/* Tier badge */}
            {currentState.tier !== "none" && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium uppercase text-[var(--text-secondary)]">
                  Verification Tier:
                </span>
                <span
                  className={`px-2 py-1 rounded text-xs font-semibold ${
                    currentState.tier === "18plus_verified"
                      ? "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200"
                      : currentState.tier === "16plus_verified"
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
                        : currentState.tier === "16plus_estimated"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
                          : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200"
                  }`}
                >
                  {currentState.tier}
                </span>
              </div>
            )}

            {/* Access Token Claims block */}
            <div className="bg-[var(--bg-primary)] rounded border border-[var(--border-color)] p-4 space-y-3">
              <h3 className="text-sm font-semibold">Access Token Claims (Community Lounge API)</h3>

              {currentState.sub ? (
                <>
                  <div>
                    <dt className="text-xs font-medium text-[var(--text-secondary)] uppercase">
                      sub (Subject)
                    </dt>
                    <dd className="font-mono text-sm mt-1 break-all">{currentState.sub}</dd>
                  </div>

                  {currentState.scope && (
                    <div>
                      <dt className="text-xs font-medium text-[var(--text-secondary)] uppercase">
                        scope (OAuth Scopes)
                      </dt>
                      <dd className="space-y-1 mt-1">
                        {currentState.scope.split(" ").map((s) => (
                          <code
                            key={s}
                            className="block font-mono text-sm bg-[var(--bg-surface)] rounded px-2 py-1 border border-[var(--border-color)]"
                          >
                            {s}
                          </code>
                        ))}
                      </dd>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-[var(--text-secondary)] italic">
                  No authenticated session
                </p>
              )}
            </div>

            {/* Namespaced OSA Custom Claims */}
            {currentState.customClaims && Object.keys(currentState.customClaims).length > 0 && (
              <div className="bg-[var(--bg-primary)] rounded border border-[var(--border-color)] p-4 space-y-4">
                <h3 className="text-sm font-semibold">Namespaced OSA Claims</h3>
                <div className="space-y-4">
                  {Object.entries(currentState.customClaims).map(([key, value]) => {
                    // Special formatting for nested objects like verification and claims
                    const isOsaNamespacedClaim = key.startsWith(
                      "https://claims.kitsunekollective.demo/osa/"
                    );
                    const claimName = isOsaNamespacedClaim
                      ? key.split("/").pop()
                      : key;

                    return (
                      <div key={key} className="text-xs space-y-2">
                        <dt className="font-medium text-[var(--text-secondary)]">
                          {claimName}:
                        </dt>
                        <dd className="font-mono bg-[var(--bg-surface)] rounded px-2 py-1 border border-[var(--border-color)] break-all text-xs overflow-auto max-h-48">
                          <pre className="whitespace-pre-wrap">
                            {typeof value === "string" || typeof value === "number"
                              ? String(value)
                              : JSON.stringify(value, null, 2)}
                          </pre>
                        </dd>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer info */}
          <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded p-3 border border-[var(--border-color)]">
            <p className="font-medium mb-1">About this preview:</p>
            <p>
              This panel displays hardcoded, illustrative data showing the Community Lounge API
              access token structure for Kitsune Kollectables' OSA compliance design. Namespaced
              custom claims carry ACR/AMR values and verification provenance (not on the ID token).
              Not connected to real Auth0 session data — that integration comes in a future slice.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
