import {
  MIXED_GUIDANCE,
  PRODUCT_COPY,
  PRODUCT_FIX,
  hasMarkupIssue,
  hasProductIssue,
} from "@/lib/api/markup-evidence";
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
            : "We only checked this one page. We did not check your product pages, prices or stock, and we cannot say whether an AI assistant will recommend you."
          : hasProductIssue(detail)
            ? PRODUCT_COPY
            : (reason && REASON_COPY[reason]) || "We could not finish the check."}
      </p>
      {!readable && reason && (
        <div className="mt-4 border-t-[3px] border-ink pt-4">
          <h3>What to do</h3>
          <p id={guidanceId} className="mt-2 max-w-[38em]">
            {hasProductIssue(detail) ? PRODUCT_FIX : REASON_FIX[reason]}
          </p>
        </div>
      )}
      <p className="small-print mt-4 border-t-[3px] border-ink pt-4">
        <b>For your web team.</b> {detail ?? "No detail was recorded."} ({method})
      </p>
    </div>
  );
}
