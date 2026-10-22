/**
 * storefront/components/IdentityPanelContent.tsx
 *
 * Presentational content of the Identity Inspector panel: ONE merged
 * identity view (docs/slice2a-design-note.md Decision 8), no data fetching.
 * Informational only: no links or actions into any inquiry, no tier or
 * "highest level" badge. Rows say Held / Not held only, as an icon plus
 * text (never colour alone), with a neutral outline mark for Not held.
 * All user-facing strings live in lib/auth/identityLabels.ts.
 */
import type { AudienceView, MergedIdentity } from "@/lib/auth/identityProjection";
import { LEVEL_NAMES } from "@/lib/auth/verificationConfig";
import {
  AUD_LABEL,
  EXPIRED_LABEL,
  FRESHNESS_LINE,
  LAST_ATTEMPT_NOTE,
  NOTHING_LOADED_TEXT,
  RECORD_LABELS,
  SCOPE_LABEL,
  TECHNICAL_DETAILS_LABEL,
  TOKEN_DETAILS_LABEL,
  describeAttemptedThreshold,
  describeClaimHeld,
  describeLastAttemptOutcome,
  describeRecordLevel,
  lastAttemptRowLabel,
} from "@/lib/auth/identityLabels";
import { DecodedTokensSection } from "@/components/DecodedTokensSection";
import { CheckCircleIcon, OutlineCircleIcon } from "@/components/icons";

export type InspectorState =
  | { kind: "signed_out" }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "loaded"; identity: MergedIdentity | null; tokens: AudienceView[] };

const CARD = "bg-[var(--bg-primary)] rounded border border-[var(--border-color)] p-4 space-y-3";
const LABEL = "text-xs font-medium text-[var(--text-secondary)] uppercase";
const CHIP =
  "block font-mono text-xs bg-[var(--bg-surface)] rounded px-2 py-1 border border-[var(--border-color)] break-all";

const STATUS_TEXT = { present: "present", expired: "expired", not_loaded: "not loaded" } as const;

function ChipList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <span className="text-sm text-[var(--text-secondary)] italic">none</span>;
  }
  return (
    <span className="block space-y-1">
      {items.map((item) => (
        <code key={item} className={CHIP}>
          {item}
        </code>
      ))}
    </span>
  );
}

function expiryText(identity: MergedIdentity): string {
  if (identity.expired) {
    return EXPIRED_LABEL;
  }
  return `expires in ${identity.expires_in_s} s`;
}

function ClaimRow(props: { level: (typeof LEVEL_NAMES)[number]; held: boolean }) {
  const { level, held } = props;
  return (
    <li data-claim={level} className="flex items-center justify-between gap-3 text-sm">
      <code className="font-mono text-xs">{level}</code>
      <span className="flex items-center gap-1.5 font-medium">
        {held ? (
          <CheckCircleIcon className="w-4 h-4 text-[var(--status-held)]" />
        ) : (
          <OutlineCircleIcon className="w-4 h-4 text-[var(--status-not-held)]" />
        )}
        <span>{describeClaimHeld(held)}</span>
      </span>
    </li>
  );
}

function IdentityView({ identity, tokens }: { identity: MergedIdentity; tokens: AudienceView[] }) {
  const osa = identity.osa;
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Claims</h3>
          <span data-field="expiry" className="text-xs text-[var(--text-secondary)]">
            {expiryText(identity)}
          </span>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{FRESHNESS_LINE}</p>
        <ul data-list="claims" className="space-y-2">
          {LEVEL_NAMES.map((level) => (
            <ClaimRow key={level} level={level} held={osa.claims[level]} />
          ))}
        </ul>
      </div>

      {osa.last_attempt !== null && (
        <div data-section="last-attempt" className={CARD}>
          <h3 className={LABEL}>{lastAttemptRowLabel(identity.source)}</h3>
          <p className="text-sm">{describeLastAttemptOutcome(osa.last_attempt.outcome)}</p>
          <p className="text-xs">{describeAttemptedThreshold(osa.last_attempt.threshold)}</p>
          <p className="text-xs text-[var(--text-secondary)]">{LAST_ATTEMPT_NOTE}</p>
        </div>
      )}

      <div data-section="verification" className={CARD}>
        <h3 className="text-sm font-semibold">Verification records</h3>
        {osa.verification.length === 0 && (
          <p className="text-sm text-[var(--text-secondary)] italic">none</p>
        )}
        <ul className="space-y-2">
          {osa.verification.map((record) => (
            <li
              key={`${record.level}-${record.verified_at}`}
              data-record="true"
              className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] p-2 text-xs"
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-[var(--text-secondary)]">{RECORD_LABELS.level}</dt>
                <dd>{describeRecordLevel(record.level)}</dd>
                <dt className="text-[var(--text-secondary)]">{RECORD_LABELS.method}</dt>
                <dd>{record.method}</dd>
                <dt className="text-[var(--text-secondary)]">{RECORD_LABELS.provider}</dt>
                <dd>{record.provider}</dd>
                <dt className="text-[var(--text-secondary)]">{RECORD_LABELS.date}</dt>
                <dd>{record.verified_at}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </div>

      <details data-section="technical" className={CARD}>
        <summary className="cursor-pointer text-sm font-semibold">{TECHNICAL_DETAILS_LABEL}</summary>
        <dl className="mt-3 space-y-3">
          <div>
            <dt className={LABEL}>acr</dt>
            <dd className="mt-1">
              <ChipList items={osa.acr === null ? [] : [osa.acr]} />
            </dd>
          </div>
          <div>
            <dt className={LABEL}>amr</dt>
            <dd className="mt-1">
              <ChipList items={osa.amr} />
            </dd>
          </div>
          <div>
            <dt className={LABEL}>ivm</dt>
            <dd className="mt-1">
              <ChipList items={osa.ivm} />
            </dd>
          </div>
        </dl>
      </details>

      <details data-section="tokens" className={CARD}>
        <summary className="cursor-pointer text-sm font-semibold">{TOKEN_DETAILS_LABEL}</summary>
        <ul className="mt-3 space-y-3">
          {tokens.map((token) => (
            <li key={token.name} data-token={token.name} className="space-y-1 text-xs">
              <p className="text-sm font-medium">
                {token.name} <span className="text-[var(--text-secondary)]">({STATUS_TEXT[token.status]})</span>
              </p>
              <div>
                <span className={LABEL}>{AUD_LABEL}</span>
                <code className={`${CHIP} mt-1`}>{token.audience}</code>
              </div>
              {token.status !== "not_loaded" && (
                <div>
                  <span className={LABEL}>{SCOPE_LABEL}</span>
                  <div className="mt-1">
                    <ChipList items={token.scope ?? []} />
                  </div>
                </div>
              )}
              {token.status !== "not_loaded" && (
                <p className="text-[var(--text-secondary)]">
                  {token.status === "expired" ? EXPIRED_LABEL : `expires in ${token.expires_in_s} s`}
                </p>
              )}
            </li>
          ))}
        </ul>
      </details>

      <DecodedTokensSection />
    </div>
  );
}

export function IdentityPanelContent(props: { state: InspectorState; onRetry: () => void }) {
  const { state, onRetry } = props;
  if (state.kind === "signed_out") {
    return <p data-state="signed_out" className="text-sm">Sign in to see your identity</p>;
  }
  if (state.kind === "loading") {
    return <p data-state="loading" className="text-sm text-[var(--text-secondary)]">Loading</p>;
  }
  if (state.kind === "error") {
    return (
      <div data-state="error" className={CARD}>
        <p className="text-sm">Could not load your identity details.</p>
        <button type="button" onClick={onRetry} className="rounded border px-3 py-1 text-sm">
          Retry
        </button>
      </div>
    );
  }
  if (state.identity === null) {
    return (
      <div className="space-y-4">
        <div data-state="nothing_loaded" className={CARD}>
          <p className="text-sm">{NOTHING_LOADED_TEXT}</p>
        </div>
      </div>
    );
  }
  return <IdentityView identity={state.identity} tokens={state.tokens} />;
}
