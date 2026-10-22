"use client";

/**
 * storefront/components/DecodedTokensSection.tsx
 *
 * Collapsed "Decoded Tokens" section of the Identity Inspector
 * (docs/slice2a-design-note.md Decision 8). The decoded payload
 * (no header, no token string, no signature) are fetched ONLY on an explicit click to
 * expand (never on panel open or window focus), held only in component
 * state, and dropped on collapse or when the panel closes (unmount). Never
 * written to browser storage, a URL or any client cache; rendered as plain
 * text with no colour or emphasis on any field. All wording lives in
 * lib/auth/identityLabels.ts. Display only, never a gate.
 */
import { useState } from "react";
import {
  COPY_DECODED_LABEL,
  DECODED_CAVEAT,
  DECODED_EMPTY_TEXT,
  DECODED_ERROR_TEXT,
  DECODED_HEADER_LINE,
  DECODED_LOADING_TEXT,
  DECODED_NOTE,
  DECODED_NOTE_LAST_ATTEMPT,
  DECODED_TOKENS_LABEL,
  EXPIRED_LABEL,
} from "@/lib/auth/identityLabels";

export interface DecodedTokenEntry {
  name: "community" | "vault";
  audience: string;
  status: "present" | "expired";
  payload: Record<string, unknown>;
}

const CARD = "bg-[var(--bg-primary)] rounded border border-[var(--border-color)] p-4 space-y-3";
const PRE =
  "font-mono text-xs bg-[var(--bg-surface)] rounded px-2 py-2 border border-[var(--border-color)] whitespace-pre-wrap break-all overflow-auto max-h-64";
const LAST_ATTEMPT_CLAIM = "https://claims.kitsunekollective.demo/osa/last_attempt";

export interface DecodedTokensViewProps {
  expanded: boolean;
  loading: boolean;
  error: boolean;
  tokens: DecodedTokenEntry[] | null;
  onToggle: (open: boolean) => void;
  onCopy: (value: string) => void;
}

function statusText(status: DecodedTokenEntry["status"]): string {
  if (status === "expired") {
    return EXPIRED_LABEL;
  }
  return "present";
}

function decodedJson(entry: DecodedTokenEntry): string {
  return JSON.stringify(entry.payload, null, 2);
}

function hasLastAttempt(entry: DecodedTokenEntry): boolean {
  return LAST_ATTEMPT_CLAIM in entry.payload;
}

export function DecodedTokensView(props: DecodedTokensViewProps) {
  const { expanded, loading, error, tokens, onToggle, onCopy } = props;
  return (
    <details
      data-section="decoded-tokens"
      className={CARD}
      open={expanded}
      onToggle={(event) => onToggle(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold">{DECODED_TOKENS_LABEL}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-[var(--text-secondary)]">{DECODED_HEADER_LINE}</p>
        <p data-note="decoded" className="text-xs text-[var(--text-secondary)]">
          {DECODED_NOTE}
        </p>
        {loading && <p className="text-sm">{DECODED_LOADING_TEXT}</p>}
        {error && <p className="text-sm">{DECODED_ERROR_TEXT}</p>}
        {expanded && tokens !== null && tokens.length === 0 && <p className="text-sm">{DECODED_EMPTY_TEXT}</p>}
        {expanded && tokens !== null && tokens.length > 0 && (
          <p className="text-xs text-[var(--text-secondary)]">{DECODED_CAVEAT}</p>
        )}
        {expanded &&
          tokens !== null &&
          tokens.map((entry) => (
            <div key={entry.name} data-token-block={entry.name} className="space-y-1">
              <p className="text-sm font-medium">
                {entry.name} <span className="text-[var(--text-secondary)]">({statusText(entry.status)})</span>
              </p>
              <pre data-decoded-token={entry.name} className={PRE}>
                {decodedJson(entry)}
              </pre>
              {hasLastAttempt(entry) && (
                <p data-note="last-attempt" className="text-xs text-[var(--text-secondary)]">
                  {DECODED_NOTE_LAST_ATTEMPT}
                </p>
              )}
              <button
                type="button"
                onClick={() => onCopy(decodedJson(entry))}
                className="rounded border px-2 py-1 text-xs"
              >
                {COPY_DECODED_LABEL}
              </button>
            </div>
          ))}
      </div>
    </details>
  );
}

async function loadDecodedTokens(): Promise<DecodedTokenEntry[] | null> {
  try {
    const response = await fetch("/api/identity/tokens", { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { tokens: DecodedTokenEntry[] };
    return body.tokens;
  } catch {
    return null;
  }
}

export function DecodedTokensSection() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [tokens, setTokens] = useState<DecodedTokenEntry[] | null>(null);

  async function handleToggle(open: boolean) {
    if (!open) {
      setExpanded(false);
      setTokens(null);
      setError(false);
      return;
    }
    setExpanded(true);
    setLoading(true);
    setError(false);
    const loaded = await loadDecodedTokens();
    setLoading(false);
    if (loaded === null) {
      setError(true);
      return;
    }
    setTokens(loaded);
  }

  function handleCopy(value: string) {
    navigator.clipboard.writeText(value).catch(() => {});
  }

  return (
    <DecodedTokensView
      expanded={expanded}
      loading={loading}
      error={error}
      tokens={tokens}
      onToggle={handleToggle}
      onCopy={handleCopy}
    />
  );
}
