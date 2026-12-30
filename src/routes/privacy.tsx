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

function Privacy() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="reading wrap band">
        <h1 className="max-w-[16em]">Privacy</h1>
        <p className="small-print mt-5 text-muted-foreground">
          Interim policy. Final wording requires legal review before paid general availability.
        </p>
        <p className="lede mt-6">
          Legibility is operated by Mindmaker LLC, a United States company, and Mindmaker Ltd, a
          United Kingdom company (together, “Mindmaker”, “we”, “us”). Mindmaker LLC and Mindmaker
          Ltd are responsible for the personal information described in this policy. Contact us at{" "}
          <a href="mailto:founders@legibility.io" className="underline">
            founders@legibility.io
          </a>
          .
        </p>

        <Section n="01" title="What we collect">
          <ul className="list-[square] space-y-1 pl-5">
            <li>
              We use your email address to send sign-in links. Your profile can include a name and
              company.
            </li>
            <li>
              We use IP addresses to limit requests. A page check sends a request to the site you
              enter. It keeps the page address, the facts we read, the fingerprints, the time and
              the outside clock’s signature. It does not keep who asked for it. We send DigiCert the
              fingerprint only.
            </li>
            <li>
              If you saved a homepage check with us in the past, we keep your email, the domain, the
              result and the time. We also record the request on our waitlist. We used these details
              to send your copy, and we use them to review the request and show your history when
              you sign in with that address.
            </li>
            <li>
              For a takedown request we keep the public link, reason and contact email so we can
              review the case and reply.
            </li>
            <li>
              For each API key we keep its name, a one-way hash, a prefix, the last four characters
              and usage dates. Save the full key when you create it. We cannot show it again.
            </li>
            <li>
              A usage record can include the account, key and request identifiers, tool, domain,
              time, duration, status, cost, confidence, source method and whether a product was
              returned. We use hashes of inputs and retry identifiers to check repeated calls. We
              can also record a hash of the result.
            </li>
            <li>
              If you report an outcome, we link it to your account and the read. We keep any
              observed price, currency and note you include. Leave buyer details out of notes.
            </li>
            <li>
              We keep subscription, checkout and invoice records, including Stripe identifiers,
              amounts and payment status. We also log administrative decisions about trials,
              waitlist requests and which accounts count as internal.
            </li>
          </ul>
        </Section>

        <Section n="02" title="Browser storage and referrals">
          <p>
            We use browser storage to keep you signed in and resume the action you chose before
            signing in. Sign out when you finish on a shared device.
          </p>
          <p>
            If you follow an invitation or campaign link, or arrive from an MCP directory, we may
            keep a first-party cookie called lg_touch for 30 days. It can hold campaign tags, an
            invitation identifier, the referring site’s hostname, a directory name and the time.
          </p>
          <p>
            If you then create an account or an API key, we record the same details against it, and
            the name of the software that first uses the key (for example curl), so we know which
            channel brought you. We use this only to understand which of our own invitations and
            listings work.
          </p>
          <p>
            If you or your agent does an errand on the practice street, three cookies called errand,
            errand_seen and errand_words hold it in that browser for a day. They record what was
            done there and any message typed to the made-up person who sent the errand. We add none
            of it to our records. The receipt for a finished errand is held in its own web address,
            without the messages, so anybody you give that address to can open it.
          </p>
          <p>
            We use Google Analytics and PostHog to measure site use. Our sign-up events can include
            the invitation and channel. Our homepage check events describe the finding and whether
            you saved it. These events omit the domain you entered and your email. As with other web
            services, your browser can send technical information, such as your IP address, when it
            contacts an analytics provider.
          </p>
        </Section>

        <Section n="03" title="The Founding 200 test">
          <p>
            When you run the test on the Founding 200 page, we keep the product URL or barcode you
            entered, what you told us you are building, how you will call Legibility and which
            stores matter to you, with the result of the read. We use them to show you the report
            and, if you create an account, to attach them to it. We count runs against daily limits
            using a one-way hash of your IP address in our test records. The product reference may
            be sent to a public source, search provider or barcode provider to carry out the lookup.
            Use only public references.
          </p>
        </Section>

        <Section n="04" title="The product cache">
          <p>
            We store product facts under public references such as product URLs and barcodes. A
            lookup can send the reference or product name to the source or a provider. We can keep
            the final public link with the result to check its origin. Keep personal details, signed
            links and credentials out of references you submit.
          </p>
        </Section>

        <Section n="05" title="How we use data">
          <p>
            We use this information to run and secure the service, respond to requests, measure
            results, manage access and reconcile usage and billing. We do not sell personal data.
          </p>
        </Section>

        <Section n="06" title="Service providers">
          <ul className="list-[square] space-y-1 pl-5">
            <li>
              Supabase provides the database and sign-in service. Vercel hosts the application.
            </li>
            <li>
              Stripe processes subscription payments. Resend handles emailed copies of saved checks
              when configured.
            </li>
            <li>Google Analytics and PostHog measure site use.</li>
            <li>Cloudflare Turnstile helps check for automated submissions to Founding 200.</li>
            <li>
              Product lookups can involve public sources, search and barcode providers, and services
              that fetch or render a public page.
            </li>
            <li>
              Where test payments are enabled, a payment facilitator receives the signed payment
              information to verify and settle the test transaction.
            </li>
          </ul>
        </Section>

        <Section n="07" title="How long we keep data">
          <p>
            An evidence record from a page check has no deletion date and cannot be edited. Anyone
            with its link can open it. It is about a public page and does not name the person who
            asked for it, so deleting your account does not remove it. Use the takedown form to ask
            for a review.
          </p>
          <p>
            Product cache entries normally expire after seven days. Prices and stock can change
            sooner. After expiry we can keep the product identifier and hashes of the original and
            redirected links. These help recognise a returning product and enforce removals. For a
            restricted page we can also retain a record of the reference to prevent reuse.
          </p>
          <p>
            While your account is active, we normally keep usage records for at least 90 days for
            billing and abuse prevention. When we delete your account, we remove linked API keys,
            usage and outcome reports, trials, Founding entries, referral details and checkout
            records from the account database. Separate administrative logs, support requests and
            records held by payment providers can remain.
          </p>
          <p>
            Saved homepage checks and waitlist records stay linked to your email after account
            deletion. They have no automatic deletion date. Unlinked Founding tests, IP hashes used
            for test limits and test payment records can also remain until removed. A test payment
            record includes a hashed payment identifier, the network, amount and status. Our
            settlement tables omit wallet addresses. Contact us to request deletion of a saved check
            or test.
          </p>
        </Section>

        <Section n="08" title="Your rights and takedowns">
          <p>
            Contact us to access or delete your account data or saved checks. Rights holders can
            request a review of an evidence record, a published homepage finding or cached product
            data via the{" "}
            <Link to="/takedown" className="underline">
              takedown form
            </Link>
            . We aim to respond within 24 hours. Confirmation means we received your request. We
            review the details before removing data.
          </p>
        </Section>

        <Section n="09" title="Security">
          <p>
            We check account access before returning private records. We use database access rules
            and limit sensitive operations to the server. Keep sign-in links and API keys private.
            Revoke an exposed key in your dashboard.
          </p>
        </Section>

        <p className="small-print mt-12 text-muted-foreground">
          Interim policy. Revised 30 December 2026. Pending legal review.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: pageMeta({
      title: "Privacy · Legibility",
      description: "The privacy policy for Legibility at legibility.io.",
      path: "/privacy",
    }),
  }),
  component: Privacy,
});
