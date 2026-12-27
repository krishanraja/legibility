import { Link } from "@tanstack/react-router";
import { Mark } from "@/components/site/Mark";
import wordmark from "@/assets/legibility-wordmark-black.png";

export function SiteFooter() {
  return (
    <footer className="site-footer band">
      <div className="wrap footer-grid">
        <div>
          <div className="footer-brand">
            <Mark />
            <img src={wordmark} width={574} height={166} alt="legibility" />
          </div>
          <p className="lede">Whether a machine can read a website, and why when it cannot.</p>
          <p className="small-print">
            <span className="inline-block">Legibility is a Mindmaker LLC company.</span>{" "}
            <span className="inline-block">Mindmaker Ltd in the UK.</span>
          </p>
        </div>
        <div className="footer-list">
          <h2>Product</h2>
          <ul>
            <li>
              <a href="/#check">Check a site</a>
            </li>
            <li>
              <Link to="/readability">The index</Link>
            </li>
            <li>
              <Link to="/why">Findings guide</Link>
            </li>
            <li>
              <Link to="/practice">Practice street</Link>
            </li>
            <li>
              <Link to="/docs">Docs</Link>
            </li>
            <li>
              <a href="/#pricing">Pricing</a>
            </li>
            <li>
              <Link to="/docs/mcp">MCP server</Link>
            </li>
            <li>
              <Link to="/docs/errors">Errors</Link>
            </li>
          </ul>
        </div>
        <div className="footer-list">
          <h2>Company</h2>
          <ul>
            <li>
              {/* Was /#thesis, an id that stopped existing when the front page was rewritten. */}
              <a href="/#method">Method</a>
            </li>
            <li>
              <Link to="/about/bot">Our crawler</Link>
            </li>
            <li>
              <a href="/#faq">FAQ</a>
            </li>
            <li>
              <Link to="/takedown">Takedown</Link>
            </li>
          </ul>
        </div>
        <div className="footer-list">
          <h2>Legal</h2>
          <ul>
            <li>
              <Link to="/terms">Terms</Link>
            </li>
            <li>
              <Link to="/privacy">Privacy</Link>
            </li>
            <li>v0.1 · pre-release</li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
