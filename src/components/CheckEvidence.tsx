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
      <p id={readable ? guidanceId : undefined} className="mt-4 max-w-[38em]">
        {readable
          ? hasMarkupIssue(detail)
            ? MIXED_GUIDANCE
            : "This check covers one homepage before scripts run. Individual product prices, availability and AI citations remain unverified."
          : hasProductIssue(detail)
            ? PRODUCT_COPY
            : (reason && REASON_COPY[reason]) || "The result was inconclusive."}
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t-[3px] border-ink pt-4 text-base">
        <div className="col-span-2">
          <dt className="font-[650]">Evidence</dt>
          <dd className="mt-1">{detail ?? "Not recorded"}</dd>
        </div>
        <div>
          <dt className="font-[650]">Verdict</dt>
          <dd className="mt-1">{verdictLabel(readable, reason, detail)}</dd>
        </div>
        <div>
          <dt className="font-[650]">Method</dt>
          <dd className="mt-1">{method}</dd>
        </div>
      </dl>
      {!readable && reason && (
        <div className="mt-4 border-t-[3px] border-ink pt-4">
          <p id={guidanceId} className="max-w-[38em]">
            {hasProductIssue(detail) ? PRODUCT_FIX : REASON_FIX[reason]}
          </p>
        </div>
      )}
    </div>
  );
}
