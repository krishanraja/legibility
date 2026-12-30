import { Link } from "@tanstack/react-router";
import { Comparison } from "@/components/evidence/Comparison";
import { DisputeCheck } from "@/components/home/DisputeCheck";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import { SAMPLE_PACK } from "@/content/sample-pack";

const STEPS = [
  [
    "We ask first",
    "We read the shop’s robots.txt file, where a site says what machines may open. If it asks machines to stay out, we stop and say so.",
  ],
  [
    "We read the page",
    "We open it under our own name, LegibilityBot. We write down the words a person could read and the data an AI shopping agent could take.",
  ],
  [
    "We fingerprint the record",
    "A fingerprint is a short code worked out from the text. If one character of the record changes, the code changes.",
  ],
  [
    "An outside clock signs it",
    "DigiCert, a separate company, signs the fingerprint with the time. We send it the fingerprint only, never the page.",
  ],
  [
    "Anyone can check it",
    "A bank, a lawyer or an auditor can test the fingerprint and the signature with free tools, without asking us.",
  ],
] as const;

const QUESTIONS = [
  [
    "Who is this for?",
    "Payments, fraud and operations leads at mid-sized and large online retailers, and the people who answer card disputes for them.",
  ],
  [
    "Why does the agent’s view matter?",
    "An AI shopping agent often reads a page’s hidden product data and not the words on the screen. When the two disagree, a buyer can be told one price or return period and charged under another.",
  ],
  [
    "Does this win a dispute?",
    "It shows what the page and its data said at a time an outside company signed. It does not prove that a buyer agreed to those terms, and the bank still decides.",
  ],
  [
    "What can it miss?",
    "We read the page as the shop first sends it and do not run its scripts. A price or a stock message added later by a script is shown as “Not shown”, never guessed.",
  ],
  [
    "Can a record be changed or deleted?",
    "No. A record is kept as it was made, and our database refuses any change to it. If a page should not have been recorded, ask us to take it down and we will review it.",
  ],
] as const;

export function EvidenceHome() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <DisputeCheck title="Prove what a shop page showed, and when">
          <p className="lede">
            People now send AI agents to shop for them. When a buyer disputes the price, the item or
            the terms, somebody has to show what the page said that day. Legibility reads the page
            both ways, as a person and as an agent, and has an outside clock sign the record.
          </p>
          <p className="mt-4">
            <Link to="/sample" className="underline">
              See a sample evidence pack
            </Link>
          </p>
        </DisputeCheck>

        <section className="band" id="sample">
          <div className="wrap">
            <h2 className="max-w-[18em]">One page can say two different things</h2>
            <p className="mt-4 max-w-[40em]">
              This example is made up. The shop cut its price on the page and forgot the data behind
              it.
            </p>
            <div className="mt-8">
              <Comparison notes={SAMPLE_PACK.disputes} />
            </div>
            <Link
              to="/sample"
              className={buttonVariants({ variant: "outline", size: "lg", className: "mt-8" })}
            >
              Open the full sample pack
            </Link>
          </div>
        </section>

        <section className="band band-rule" id="how">
          <div className="wrap">
            <h2 className="max-w-[16em]">How sealing works</h2>
            <ol className="steps mt-8">
              {STEPS.map(([name, words]) => (
                <li key={name}>
                  <h3>{name}</h3>
                  <p className="mt-2">{words}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band band-gold" id="pricing">
          <div className="wrap split">
            <div>
              <h2 className="max-w-[16em]">Prices</h2>
              <p className="mt-4 max-w-[36em]">
                Reading products by software has its own plans, starting free. They are in the{" "}
                <Link to="/docs" className="underline">
                  developer guide
                </Link>
                .
              </p>
            </div>
            <div className="rows">
              <div>
                <h3>One page, checked now</h3>
                <p className="price-line">Free</p>
                <p className="mt-2 max-w-[36em]">
                  The comparison, the signed record and the evidence pack. No account.
                </p>
              </div>
              <div>
                <h3>Evidence record subscription</h3>
                <p className="price-line">$299 a month</p>
                <p className="mt-2 max-w-[36em]">
                  For teams that need dated records all year round. It is not open yet, so nobody
                  can be charged. The free check works today.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="band" id="faq">
          <div className="wrap">
            <h2>Common questions</h2>
            <dl className="rows facts mt-8 max-w-[62rem]">
              {QUESTIONS.map(([question, answer]) => (
                <div key={question}>
                  <dt className="font-[650]">{question}</dt>
                  <dd>{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
