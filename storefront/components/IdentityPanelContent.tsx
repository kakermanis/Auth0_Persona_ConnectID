/**
 * storefront/components/IdentityPanelContent.tsx
 *
 * Presentational content of the Identity Inspector panel: ONE merged
 * identity view (docs/implementation/slice2a-design-note.md Decision 8), no data fetching.
 * Informational only: no links or actions into any inquiry, no tier or
 * "highest level" badge. Rows say Held / Not held only, as an icon plus
 * text (never colour alone), with a neutral outline mark for Not held.
 * All user-facing strings live in lib/auth/identityLabels.ts.
 */
import type { ReactNode } from "react";
import type { AudienceView, MergedIdentity, VerificationRecord } from "@/lib/auth/identityProjection";
import { LEVEL_NAMES, NO_LEVELS_HELD } from "@/lib/auth/verificationConfig";
import {
  AUD_LABEL,
  EXPIRED_LABEL,
  FRESHNESS_LINE,
  LAST_ATTEMPT_NOTE,
  NOTHING_LOADED_TEXT,
  RECORD_LABELS,
  SCOPE_LABEL,
  SIGNED_OUT_TEXT,
  CLAIMS_LABEL,
  NO_RECORDS_TEXT,
  VERIFICATION_RECORDS_LABEL,
  TOKEN_DETAILS_LABEL,
  describeAttemptedThreshold,
  describeClaimHeld,
  describeLastAttemptOutcome,
  lastAttemptRowLabel,
} from "@/lib/auth/identityLabels";
import { DecodedTokensSection } from "@/components/DecodedTokensSection";
import { DemoResetSection } from "@/components/DemoResetSection";
import { CheckCircleIcon, OutlineCircleIcon } from "@/components/icons";

export type InspectorState =
  | { kind: "signed_out" }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "loaded"; identity: MergedIdentity | null; verifications: VerificationRecord[]; tokens: AudienceView[] };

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

/** The fixed four-row Held / Not held list; shared by the signed-in and signed-out Claims cards. */
function ClaimsList({ claims }: { claims: Record<(typeof LEVEL_NAMES)[number], boolean> }) {
  return (
    <ul data-list="claims" className="space-y-2">
      {LEVEL_NAMES.map((level) => (
        <ClaimRow key={level} level={level} held={claims[level]} />
      ))}
    </ul>
  );
}

function ClaimsCard({ children }: { children: ReactNode }) {
  return (
    <details data-section="claims" className={CARD} open>
      <summary className="cursor-pointer text-sm font-semibold">{CLAIMS_LABEL}</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

function ClaimsSection({ identity }: { identity: MergedIdentity | null }) {
  const osa = identity?.osa;
  if (identity === null || osa === undefined) {
    return (
      <ClaimsCard>
        <p data-state="nothing_loaded" className="text-sm">
          {NOTHING_LOADED_TEXT}
        </p>
      </ClaimsCard>
    );
  }
  return (
    <ClaimsCard>
      <p data-field="expiry" className="text-xs text-[var(--text-secondary)]">
        {expiryText(identity)}
      </p>
      <p className="text-xs text-[var(--text-secondary)]">{FRESHNESS_LINE}</p>
      <ClaimsList claims={osa.claims} />
      {osa.last_attempt !== null && (
        <div data-section="last-attempt" className="space-y-1">
          <h4 className={LABEL}>{lastAttemptRowLabel(identity.source)}</h4>
          <p className="text-sm">{describeLastAttemptOutcome(osa.last_attempt.outcome)}</p>
          <p className="text-xs">{describeAttemptedThreshold(osa.last_attempt.threshold)}</p>
          <p className="text-xs text-[var(--text-secondary)]">{LAST_ATTEMPT_NOTE}</p>
        </div>
      )}
    </ClaimsCard>
  );
}

/** Logged out: no session and no token, so every level is simply not held. No fetch, no age data. */
function SignedOutClaims() {
  console.log("[debug] inspector: signed out, rendering default all-not-held claims");
  return (
    <ClaimsCard>
      <ClaimsList claims={NO_LEVELS_HELD} />
      <p data-state="signed_out" className="text-sm">
        {SIGNED_OUT_TEXT}
      </p>
    </ClaimsCard>
  );
}

/** One consistent order: verified_at, oldest first; never by level or method. */
function sortByVerifiedAt(records: VerificationRecord[]): VerificationRecord[] {
  return [...records].sort((a, b) => Date.parse(a.verified_at) - Date.parse(b.verified_at));
}

/** Long values (inquiry id, verification type) truncate on one line; the title carries the full value. */
function RecordLine(props: { label: string; value: string }) {
  return (
    <>
      <dt className="text-[var(--text-secondary)]">{props.label}</dt>
      <dd className="min-w-0 truncate" title={props.value}>
        {props.value}
      </dd>
    </>
  );
}

/** Values are shown exactly as stored, as plain escaped text. */
function VerificationRecordsSection({ records }: { records: VerificationRecord[] }) {
  return (
    <details data-section="verification" className={CARD} open>
      <summary className="cursor-pointer text-sm font-semibold">{VERIFICATION_RECORDS_LABEL}</summary>
      <div className="mt-3 space-y-3">
        {records.length === 0 && <p className="text-sm">{NO_RECORDS_TEXT}</p>}
        <ul className="space-y-2">
          {sortByVerifiedAt(records).map((record) => (
            <li
              key={`${record.level}-${record.verified_at}`}
              data-record="true"
              className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] p-2 text-xs"
            >
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                <RecordLine label={RECORD_LABELS.level} value={record.level} />
                <RecordLine label={RECORD_LABELS.method} value={record.method} />
                <RecordLine label={RECORD_LABELS.provider} value={record.provider} />
                {record.verification_types.length > 0 && (
                  <RecordLine label={RECORD_LABELS.types} value={record.verification_types.join(", ")} />
                )}
                <RecordLine label={RECORD_LABELS.date} value={record.verified_at} />
                {record.inquiry_id !== undefined && (
                  <RecordLine label={RECORD_LABELS.inquiry} value={record.inquiry_id} />
                )}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function LoadedView(props: { identity: MergedIdentity | null; verifications: VerificationRecord[]; tokens: AudienceView[] }) {
  const { identity } = props;
  // Defence in depth: the boundary already guarantees arrays, but a render must never throw.
  const verifications = Array.isArray(props.verifications) ? props.verifications : [];
  const tokens = Array.isArray(props.tokens) ? props.tokens : [];
  return (
    <div className="space-y-4">
      <ClaimsSection identity={identity} />
      <VerificationRecordsSection records={verifications} />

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
      <DemoResetSection />
    </div>
  );
}

export function IdentityPanelContent(props: { state: InspectorState; onRetry: () => void }) {
  const { state, onRetry } = props;
  if (state.kind === "signed_out") {
    return <SignedOutClaims />;
  }
  if (state.kind === "loading") {
    return <p data-state="loading" className="text-sm text-[var(--text-secondary)]">Loading</p>;
  }
  if (state.kind === "error") {
    return (
      <div className="space-y-4">
        <div data-state="error" className={CARD}>
          <p className="text-sm">Could not load your identity details.</p>
          <button type="button" onClick={onRetry} className="rounded border px-3 py-1 text-sm">
            Retry
          </button>
        </div>
        <DemoResetSection />
      </div>
    );
  }
  return <LoadedView identity={state.identity} verifications={state.verifications} tokens={state.tokens} />;
}
