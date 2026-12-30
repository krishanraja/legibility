import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { pageMeta } from "@/lib/seo";

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2>
        <span className="mr-3">{n}</span>
        {title}
      </h2>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function Terms() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="reading wrap band">
        <h1 className="max-w-[16em]">Terms of service</h1>
        <p className="small-print mt-5 text-muted-foreground">
          Interim terms. Final wording requires legal review before paid general availability. This
          is not legal advice.
        </p>
        <p className="lede mt-6">
          Legibility is operated by Mindmaker LLC, a United States company, and Mindmaker Ltd, a
          United Kingdom company (together, “Mindmaker”, “we”, “us”). Contact us at{" "}
          <a href="mailto:founders@legibility.io" className="underline">
            founders@legibility.io
          </a>
          .
        </p>

        <Section n="01" title="The service">
          <p>
            The free page check reads one public shop page. It compares what a person could read
            with the data an AI shopping agent could take, keeps a record of both, and has DigiCert,
            a separate company, sign the record’s fingerprint with the time. The checker identifies
            itself and checks robots.txt before requesting the page. Our separate index reports on a
            fixed group of websites.
          </p>
          <p>
            A kept record cannot be edited, has no end date, and can be opened by anyone who has its
            link. Send only public pages. A record says what a page showed when we read it. It does
            not prove that a buyer agreed to anything, it does not decide a dispute, and it is not
            legal advice. Pages can show different things to different visitors, and we do not run a
            page’s scripts.
          </p>
          <p>
            The product API looks up a product by URL, GTIN barcode or name. A successful read can
            include product facts, confidence scores, a price range, a source method and the cost of
            the read. The available tools differ between REST and MCP. A page check cannot tell you
            whether the API will find a particular product.
          </p>
        </Section>

        <Section n="02" title="Accounts and API keys">
          <p>
            Keep your secret key (lgk_) confidential. We treat calls made with your key as yours and
            count trusted reads towards your allowance. If you expose a key, revoke it in your
            dashboard and create a replacement.
          </p>
        </Section>

        <Section n="03" title="Acceptable use">
          <p>You agree not to:</p>
          <ul className="list-[square] space-y-1 pl-5">
            <li>exceed your plan’s rate limits or share a key to circumvent them;</li>
            <li>
              use Legibility to bypass authentication, paywalls, CAPTCHAs, or anti-bot controls on
              any source;
            </li>
            <li>resell or redistribute the raw cache as a bulk dataset;</li>
            <li>use the service for unlawful purposes or in violation of a source site’s terms.</li>
          </ul>
          <p>You are responsible for ensuring your downstream use complies with applicable law.</p>
        </Section>

        <Section n="04" title="Data and intellectual property">
          <p>
            Legibility extracts publicly available, factual product data (titles, identifiers,
            specs, availability, and price observations) and caches it to serve future calls. We do
            not provide product images or verbatim creative descriptions. Factual data is not owned
            by Legibility; you are granted the right to use the returned objects in your
            application.
          </p>
        </Section>

        <Section n="05" title="Confidence and price ranges">
          <p>
            A trusted read returns a product with an overall confidence score of at least 0.7. That
            score estimates product accuracy. It cannot guarantee the price, currency, stock or
            exact variant. A price range can come from a single page. Several methods can count the
            same offer. Results can come from a cache for up to seven days.
          </p>
          <p>
            Check the observation time and verify the offer with the seller before relying on it.
            Confirm the variant, currency and final amount at checkout. Verify any result you use
            for a high-stakes decision.
          </p>
        </Section>

        <Section n="06" title="Billing">
          <p>
            Stripe handles monthly subscriptions. We count a call towards your allowance only when
            it returns a trusted product. A comparison that returns one or more trusted products
            counts once. Free stops at its allowance. We show extra usage on paid plans and will
            tell you before invoicing for it. We do not charge for extra usage automatically.
          </p>
          <p>
            We may offer one free trial per account, lasting up to 30 days with a stated number of
            trusted reads. The trial needs no card and carries no charge. A paid subscription takes
            priority. Without a paid plan, the Free allowance applies after the trial ends or runs
            out.
          </p>
          <p>
            The evidence record subscription is a separate plan at 299 USD a month. It is not open
            yet, and nobody can be charged for it until it is. Pay per call over x402 is parked and
            takes no payment.
          </p>
        </Section>

        <Section n="07" title="Refunds">
          <p>
            Interim policy: metered usage fees are non-refundable. Subscription issues are handled
            case by case; contact support and we will make it right where reasonable. You can cancel
            a subscription at any time from the billing portal; access continues to the end of the
            paid period.
          </p>
        </Section>

        <Section n="08" title="Takedowns">
          <p>
            Rights holders may request removal of cached data, or a review of a kept evidence
            record, via the{" "}
            <Link to="/takedown" className="underline">
              takedown form
            </Link>
            . Confirmation records the request for review. We purge matching cache entries promptly
            and can block re-caching of a source on request.
          </p>
        </Section>

        <Section n="09" title="Warranty, liability, and indemnity">
          <p>
            The service is provided “as is” without warranties of any kind. To the maximum extent
            permitted by law, Legibility is not liable for indirect or consequential damages, and
            total liability is limited to the fees you paid in the prior three months. You agree to
            indemnify Legibility for claims arising from your downstream use of the data.
          </p>
        </Section>

        <Section n="10" title="Termination and changes">
          <p>
            Either party may stop the service at any time. We may update these terms; material
            changes will be noted here with a new date. Governing law and venue will be finalized
            with counsel before paid GA.
          </p>
        </Section>

        <p className="small-print mt-12 text-muted-foreground">
          Interim terms. Revised 30 December 2026. Pending legal review.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: pageMeta({
      title: "Terms · Legibility",
      description: "The terms of service for Legibility at legibility.io.",
      path: "/terms",
    }),
  }),
  component: Terms,
});
