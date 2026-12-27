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
          <p className="lede">We test how well websites work with AI assistants.</p>
          <p className="small-print">
            <span className="inline-block">Legibility is a Mindmaker LLC company.</span>{" "}
            <span className="inline-block">Mindmaker Ltd in the UK.</span>
          </p>
        </div>
        <div className="footer-list">
          <h2>For shops</h2>
          <ul>
            <li>
              <a href="/#check">Check your homepage</a>
            </li>
            <li>
              <Link to="/readability">Weekly results</Link>
            </li>
            <li>
              <Link to="/why">Help with results</Link>
            </li>
            <li>
              <a href="/#method">How the check works</a>
            </li>
            <li>
              <a href="/#faq">Common questions</a>
            </li>
            <li>
              <Link to="/about/bot">Our visits to your site</Link>
            </li>
            <li>
              <Link to="/takedown">Ask us to remove something</Link>
            </li>
          </ul>
        </div>
        <div className="footer-list">
          <h2>For developers</h2>
          <ul>
            <li>
              <Link to="/docs">Developer guide</Link>
            </li>
            <li>
              <Link to="/docs/mcp">Connect an AI assistant</Link>
            </li>
            <li>
              <Link to="/practice">Practice shops</Link>
            </li>
            <li>
              <a href="/#pricing">Prices</a>
            </li>
            <li>
              <Link to="/docs/errors">Error messages</Link>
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
            <li>Early version (0.1)</li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
