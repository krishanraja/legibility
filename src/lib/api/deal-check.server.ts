// The two answers Legibility gives about a deal between two companies' agents.
//
// checkTerms, before the work: what do the terms leave open? It hands back the terms signed, with
// the time. checkDeal, afterwards: do the two counts and the bill agree with those terms? It only
// takes terms we signed, so nobody can change them once the counts are in, and it says whether
// they were put to us before the work or after it.
//
// Nothing is kept. What a caller sends is read, answered and dropped, and the caller holds the
// signed answers. A seller's access key is used once, to ask the seller's agent for its own
// record, and appears in no answer.
import { createHash } from "node:crypto";
import { z } from "zod";
import { APP_ORIGIN } from "@/config/product";
import { AgentUnanswered, askAgent } from "./ask-agent.server";
import { adcpFacts, adcpOrder, adcpReports, adcpTerms, DealProblem, orderKey } from "./deal-adcp";
import { factsOf, termsOf } from "./deal-lines";
import type { agentAddress, dealQuestion, termsQuestion } from "./deal-questions";
import { matchLine, type LineAnswer, type Side, type Terms } from "./deal-match";
import { openPoints } from "./deal-terms";
import { canonical, opened, signed, type JsonObject } from "./signing.server";

const TERMS = "legibility-terms+jws";
const DEAL = "legibility-deal+jws";

type Seller = z.infer<typeof agentAddress> & { account?: z.infer<ReturnType<typeof z.json>> };

/** Where a message came from: its owner's own agent when we asked, or the caller's word. */
type Source = { from: "seller_agent"; host: string } | { from: "caller" };
type TermsRecord = {
  given_at: string;
  source: Source;
  order?: z.infer<typeof orderKey>;
  lines: Terms[];
};

const fingerprint = (value: unknown) =>
  createHash("sha256")
    .update(canonical(value as JsonObject))
    .digest("hex");

/** Ask for one message and read it as the rulebook says it should be. */
async function asked<T>(
  { account, ...address }: Seller,
  tool: string,
  ask: Record<string, unknown>,
  shape: z.ZodType<T>,
): Promise<T> {
  const [answer] = await askAgent(address, [
    { tool, ask: { ...(account ? { account } : {}), ...ask } },
  ]);
  const read = shape.safeParse(answer);
  if (!read.success)
    throw new AgentUnanswered(`The seller's agent answered ${tool} in a form we cannot read.`);
  return read.data;
}

const theirs = ({ url }: { url: string }): Source => ({
  from: "seller_agent",
  host: new URL(url).hostname,
});

async function termsFrom(
  question: z.infer<typeof termsQuestion>,
): Promise<Omit<TermsRecord, "given_at">> {
  if (question.lines) return { source: { from: "caller" }, lines: termsOf(question.lines) };
  const adcp = question.adcp!;
  let order: z.infer<typeof adcpOrder>["order"];
  let source: Source = { from: "caller" };
  if ("order" in adcp) order = adcp.order;
  else {
    const { media_buys } = await asked(
      adcp.seller,
      "get_media_buys",
      { media_buy_ids: [adcp.media_buy_id] },
      z.object({ media_buys: z.array(adcpOrder.shape.order).max(100) }),
    );
    const found = media_buys.find((o) => o.media_buy_id === adcp.media_buy_id);
    if (!found) throw new DealProblem(`The seller's agent has no order ${adcp.media_buy_id}.`);
    order = found;
    source = theirs(adcp.seller);
  }
  return {
    source,
    order: orderKey.parse(order),
    lines: adcpTerms({ order, agreed: adcp.agreed }),
  };
}

/** Before the work: the points the terms leave open, and the terms signed with the time. */
export async function checkTerms(question: z.infer<typeof termsQuestion>, now: Date) {
  const record: TermsRecord = { given_at: now.toISOString(), ...(await termsFrom(question)) };
  const open = openPoints(record.lines);
  return {
    status: open.length ? "open" : "settled",
    open,
    lines: record.lines,
    source: record.source,
    given_at: record.given_at,
    terms: signed(TERMS, record as unknown as JsonObject),
  };
}

/** Add amounts that are all written with the same number of places. */
function sum(amounts: string[]): string | null {
  if (!amounts.length) return null;
  const places = amounts[0].split(".")[1]?.length ?? 0;
  const digits = amounts
    .reduce((all, value) => all + BigInt(value.replace(".", "")), 0n)
    .toString()
    .padStart(places + 1, "0");
  return places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits;
}
/** A total only when every line has the amount: a part of a bill is not the bill. */
const whole = (amounts: (string | null)[]) =>
  amounts.every((value) => value !== null) ? sum(amounts) : null;

/** After the work: each line's answer, the totals, and the whole of it signed. */
export async function checkDeal(
  { terms: token, reports }: z.infer<typeof dealQuestion>,
  now: Date,
) {
  const terms = opened(TERMS, token) as unknown as TermsRecord | null;
  if (!terms)
    throw new DealProblem(
      "We did not sign these terms, or they were changed. Send them to check_terms first.",
    );
  const undecided = openPoints(terms.lines).find(({ point }) => point === "deciding_count");
  if (undecided)
    throw new DealProblem(
      `${undecided.say} Both sides have to settle that before the counts can be compared.`,
    );

  let facts;
  let start: string;
  let source: Source = { from: "caller" };
  if ("adcp" in reports) {
    if (!terms.order)
      throw new DealProblem(
        "The terms are written out line by line, so the reports have to be too.",
      );
    let read: z.infer<typeof adcpReports>;
    if ("delivery" in reports.adcp) read = reports.adcp;
    else {
      const { seller, start_date, end_date, usage, bill } = reports.adcp;
      source = theirs(seller);
      const delivery = await asked(
        seller,
        "get_media_buy_delivery",
        { media_buy_ids: [terms.order.media_buy_id], start_date, end_date },
        adcpReports.shape.delivery,
      );
      read = { delivery, usage, bill };
    }
    facts = adcpFacts(terms.order, terms.lines, read);
    start = read.delivery.reporting_period.start;
  } else {
    const known = new Set(terms.lines.map(({ line }) => line));
    const stray = reports.lines.find(({ line }) => !known.has(line));
    if (stray) throw new DealProblem(`The terms have no line called ${stray.line}.`);
    facts = factsOf(terms.lines, reports);
    start = reports.period.start;
  }

  const lines = terms.lines.map((line, i) =>
    matchLine(line as Terms & { decides: Side }, facts[i], now),
  );
  const any = (verdict: LineAnswer["verdict"]) => lines.some((line) => line.verdict === verdict);
  const answer = {
    checked_at: now.toISOString(),
    verdict: any("does_not_match")
      ? "does_not_match"
      : any("cannot_tell")
        ? "cannot_tell"
        : "matches",
    currency: terms.lines[0].currency,
    payable_now: whole(lines.map((line) => line.payable_now)),
    in_dispute: whole(lines.map((line) => line.in_dispute)),
    over_billed: sum(lines.flatMap((line) => line.over_billed ?? [])),
    lines,
    terms: {
      given_at: terms.given_at,
      before_the_work: Date.parse(terms.given_at) <= Date.parse(start),
      source: terms.source,
      sha256: createHash("sha256").update(token).digest("hex"),
    },
    reports: { seller: source, buyer: { from: "caller" }, sha256: fingerprint(facts) },
  };
  const statement = signed(DEAL, answer as unknown as JsonObject);
  return { ...answer, statement, read_it_at: `${APP_ORIGIN}/statement#${statement}` };
}
