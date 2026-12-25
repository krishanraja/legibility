import {
  MIXED_GUIDANCE,
  PRODUCT_COPY,
  PRODUCT_FIX,
  hasMarkupIssue,
  hasProductIssue,
} from "@/lib/api/markup-evidence";
import { verdictLabel } from "@/lib/api/cohort";
import { REASON_COPY, REASON_FIX, type FailureReason } from "@/lib/api/readability";

type Evidence = {
  readable: boolean;
  reason: FailureReason | null;
  method: string;
  detail: string | null;
  guidanceId?: string;
};

// A stored check and its first rendering should give the same advice.
// Keep the source evidence at reading width even on a narrow phone.
export function CheckEvidence({ readable, reason, method, detail, guidanceId }: Evidence) {
  return (
    <div className="wrap-anywhere">
      <p id={readable ? guidanceId : undefined} className="mt-3 text-muted-foreground">
        {readable
          ? hasMarkupIssue(detail)
            ? MIXED_GUIDANCE
            : "This check covers one homepage before scripts run. Individual product prices, availability and AI citations remain unverified."
          : hasProductIssue(detail)
            ? PRODUCT_COPY
            : (reason && REASON_COPY[reason]) || "The result was inconclusive."}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-hairline pt-4 font-mono text-xs">
        <div className="col-span-2">
          <dt className="text-muted-foreground">evidence</dt>
          <dd className="mt-1 font-sans text-sm leading-relaxed text-foreground">
            {detail ?? "Not recorded"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">verdict</dt>
          <dd className="mt-1 text-foreground">{verdictLabel(readable, reason, detail)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">method</dt>
          <dd className="mt-1 text-foreground">{method}</dd>
        </div>
      </dl>
      {!readable && reason && (
        <p id={guidanceId} className="mt-4 border-t border-hairline pt-4 text-sm text-foreground">
          {hasProductIssue(detail) ? PRODUCT_FIX : REASON_FIX[reason]}
        </p>
      )}
    </div>
  );
}
