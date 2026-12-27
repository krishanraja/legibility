import { useEffect } from "react";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { HOME_WORDS, homeFaq, HomePage } from "@/components/home/HomePage";
import { ShopperPage } from "@/components/shopper/ShopperPage";
import { frontPageData } from "@/lib/api/visits.functions";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/")({
  // The record of where our own AI shopper stopped, or null while that page is switched off
  // (LEGIBILITY_VISITS) and the homepage shows. If the record cannot be fetched
  // the homepage shows too, so the front door never opens on an error.
  loader: async () => {
    try {
      return await frontPageData();
    } catch {
      return null;
    }
  },
  // The record changes when the shopper next goes out, not while somebody reads it. Without this
  // every link to a part of the page, and every shop looked up, would fetch the whole record again.
  staleTime: 10 * 60_000,
  head: ({ loaderData }) => {
    if (loaderData) {
      // Counted from the record, like every figure on the page itself.
      const shops = loaderData.answers.filter((a) => a.visited).length;
      return {
        meta: pageMeta({
          title: "Legibility · Where an AI shopper stopped at online shops",
          description: shops
            ? `An AI shopper went to ${shops} online ${shops === 1 ? "shop" : "shops"}. Read where it stopped at each one, step by step, with the limits of the trial and the count by step.`
            : "Legibility sends an AI shopper to online shops and records, step by step, where it could and could not get on with buying.",
          path: "/",
        }),
      };
    }
    return { meta: pageMeta({ ...HOME_WORDS, path: "/" }), scripts: homeFaq() };
  },
  component: FrontPage,
});

/** The parts of the homepage that the menu, the footer, the dashboard and old links point at. */
const ON_THE_HOMEPAGE = /^(?:check|pricing|method|faq)$/;

/**
 * The front page: the shopper's record when there is one to draw, the homepage when not. While the
 * record shows, a link to a part of the homepage is sent on to that part at /check. The move is
 * made inside the app, so a saved check the reader chose to run again travels with it.
 */
function FrontPage() {
  const data = Route.useLoaderData();
  const hash = useLocation({ select: (at) => at.hash });
  const navigate = useNavigate();
  const elsewhere = data !== null && ON_THE_HOMEPAGE.test(hash);
  useEffect(() => {
    if (elsewhere) void navigate({ to: "/check", hash, replace: true });
  }, [elsewhere, hash, navigate]);
  return data ? <ShopperPage answers={data.answers} limits={data.limits} /> : <HomePage />;
}
