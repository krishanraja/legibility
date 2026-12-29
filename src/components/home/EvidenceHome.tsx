import { Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { DisputeCheck } from "@/components/home/DisputeCheck";
import { SAMPLE_PACK } from "@/content/sample-pack";

export function EvidenceHome() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content">
        <section className="band band-ink">
          <div className="wrap">
            <h1 className="headline-band max-w-[14em]">
              Keep a dated record of what a shop page showed
            </h1>
            <p className="lede mt-6 max-w-[38em]">
              Legibility reads a product page or a terms page when you ask. It writes down the
              price, stock, shipping, returns and checkout words a person could see, and the facts
              an AI shopping agent could take from the same page. A sealed snapshot can be checked
              later without asking us.
            </p>
            <p className="mt-8">
              <a href="#check" className="underline">
                Check a page
              </a>
              {" · "}
              <Link to="/sample" className="underline">
                See a sample evidence pack
              </Link>
            </p>
          </div>
        </section>

        <section className="band">
          <div className="wrap">
            <DisputeCheck />
          </div>
        </section>

        <section className="band" id="sample">
          <div className="wrap">
            <h2 className="max-w-[16em]">A sample evidence pack</h2>
            <p className="lede mt-4 max-w-[38em]">
              This example is made up. It shows the shape of a pack: the page, the two views, the
              hash, the time, and the steps to check it. It is not a reading of a real shop.
            </p>
            <dl className="mt-8 grid max-w-[40em] gap-4">
              <div>
                <dt className="font-semibold">Page</dt>
                <dd>{SAMPLE_PACK.page}</dd>
              </div>
              <div>
                <dt className="font-semibold">Price a person could see</dt>
                <dd>{SAMPLE_PACK.seenPrice}</dd>
              </div>
              <div>
                <dt className="font-semibold">Price an agent could take</dt>
                <dd>{SAMPLE_PACK.agentPrice}</dd>
              </div>
              <div>
                <dt className="font-semibold">Sealed at</dt>
                <dd>{SAMPLE_PACK.stampedAt}</dd>
              </div>
            </dl>
            <p className="mt-6">
              <Link to="/sample" className="underline">
                Open the full sample pack
              </Link>
            </p>
          </div>
        </section>

        <section className="band" id="how">
          <div className="wrap">
            <h2 className="max-w-[16em]">How sealing and checking work</h2>
            <ol className="mt-6 max-w-[40em] list-decimal space-y-4 pl-5">
              <li>
                We read the shop&apos;s robots.txt file first. If it asks machines to stay out, we
                stop and say so.
              </li>
              <li>
                We open the page once, under our own name, and keep the facts from that reading.
              </li>
              <li>
                We fingerprint those facts. The fingerprint changes if a single character changes.
              </li>
              <li>
                An outside clock, DigiCert, signs that fingerprint with the time. We send the clock
                only the fingerprint, not the page.
              </li>
              <li>
                Anyone can check the fingerprint and the clock&apos;s signature with ordinary tools,
                without asking Legibility.
              </li>
            </ol>
            <p className="mt-6 max-w-[40em]">
              The record says what the page showed at that time. It does not prove that a buyer
              agreed to those terms, and it does not decide a card dispute.
            </p>
          </div>
        </section>

        <section className="band band-gold" id="pricing">
          <div className="wrap">
            <h2 className="max-w-[16em]">Evidence record</h2>
            <p className="mt-4 text-4xl font-[850]">$299 a month</p>
            <p className="lede mt-4 max-w-[38em]">
              For payments, fraud and operations teams that need a dated record of what a shop page
              showed. Checkout stays closed until card payments are switched on. The free check
              stays free.
            </p>
          </div>
        </section>

        <section className="band" id="faq">
          <div className="wrap">
            <h2>Common questions</h2>
            <dl className="mt-6 max-w-[40em] space-y-6">
              <div>
                <dt className="font-semibold">Who is this for?</dt>
                <dd className="mt-2">
                  Payments, fraud and operations leads at mid-sized and large retailers, and the
                  people who answer card disputes for them.
                </dd>
              </div>
              <div>
                <dt className="font-semibold">Does a pass mean an agent can buy?</dt>
                <dd className="mt-2">
                  No. The check compares what the page showed. It does not place an order.
                </dd>
              </div>
              <div>
                <dt className="font-semibold">Can I check the seal myself?</dt>
                <dd className="mt-2">
                  Yes. The pack includes the fingerprint, the clock&apos;s reply, and the steps.
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
