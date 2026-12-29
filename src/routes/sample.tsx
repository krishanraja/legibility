import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SAMPLE_PACK } from "@/content/sample-pack";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/sample")({
  head: () => ({
    meta: pageMeta({
      title: "Sample evidence pack · Legibility",
      description:
        "A made-up evidence pack showing the page, the two views, the hash, the time, and how to check them.",
      path: "/sample",
    }),
  }),
  component: SamplePack,
});

function SamplePack() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="wrap band">
        <h1 className="max-w-[16em]">Sample evidence pack</h1>
        <p className="lede mt-6 max-w-[38em]">
          This pack is made up. The shop address is an example, not a real retailer. A real pack
          uses the same parts, with the hash and time from that reading.
        </p>
        <dl className="mt-8 max-w-[40em] space-y-4">
          <div>
            <dt className="font-semibold">Page</dt>
            <dd>{SAMPLE_PACK.page}</dd>
          </div>
          <div>
            <dt className="font-semibold">Item a person could see</dt>
            <dd>{SAMPLE_PACK.seenTitle}</dd>
          </div>
          <div>
            <dt className="font-semibold">Item an agent could take</dt>
            <dd>{SAMPLE_PACK.agentTitle}</dd>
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
            <dt className="font-semibold">Returns</dt>
            <dd>{SAMPLE_PACK.returns}</dd>
          </div>
          <div>
            <dt className="font-semibold">Sealed at</dt>
            <dd>{SAMPLE_PACK.stampedAt}</dd>
          </div>
          <div>
            <dt className="font-semibold">Example hash</dt>
            <dd>
              <code className="break-all">{SAMPLE_PACK.sha256}</code>
            </dd>
          </div>
        </dl>
        <h2 className="mt-10">How to check a real pack</h2>
        <ol className="mt-4 max-w-[40em] list-decimal space-y-3 pl-5">
          <li>Save the sealed statement from the pack.</li>
          <li>Fingerprint it with sha256sum. The result must match the hash in the pack.</li>
          <li>
            Check the clock&apos;s signature with openssl and DigiCert&apos;s own root certificate.
          </li>
        </ol>
        <p className="mt-6 max-w-[40em]">{SAMPLE_PACK.limits}</p>
        <p className="mt-8">
          <Link to="/" hash="check" className="underline">
            Check a page
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
