import type { ReactNode } from "react";
import { tokenizeInline, type Block } from "@/lib/answers";
import { curly } from "@/lib/curly";

/**
 * Renders the answer-hub Markdown subset as React elements.
 *
 * No dangerouslySetInnerHTML anywhere: the parse in src/lib/answers.ts produces blocks and
 * inline tokens, and each becomes an element here, so a post cannot inject markup. Humans and
 * crawlers get the same server-rendered HTML.
 */

export function Inline({ text }: { text: string }) {
  const out: ReactNode[] = tokenizeInline(text).map((t, i) => {
    if (t.kind === "code") {
      return (
        <code key={i} className="bg-surface px-[0.15em] py-0.5 font-mono text-[0.9em]">
          {t.text}
        </code>
      );
    }
    if (t.kind === "strong") {
      return <strong key={i}>{curly(t.text)}</strong>;
    }
    if (t.kind === "link") {
      const external = /^https?:\/\//.test(t.href) && !t.href.startsWith("https://legibility.io");
      return (
        <a
          key={i}
          href={t.href}
          className="font-semibold underline"
          {...(external ? { rel: "noopener" } : {})}
        >
          {curly(t.text)}
        </a>
      );
    }
    return curly(t.text);
  });
  return <>{out}</>;
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "h2":
            return (
              <h2 key={i} id={b.id} className="mt-14">
                <Inline text={b.text} />
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} id={b.id} className="mt-9">
                <Inline text={b.text} />
              </h3>
            );
          case "code":
            return (
              <pre
                role="group"
                aria-label={b.lang ? `${b.lang} example` : "Code example"}
                tabIndex={0}
                key={i}
                className="code-block mt-5"
              >
                <code data-lang={b.lang}>{b.code}</code>
              </pre>
            );
          case "ul":
            return (
              <ul key={i} className="mt-5 list-[square] space-y-2 pl-6">
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Inline text={it} />
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="mt-5 list-decimal space-y-2 pl-6">
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Inline text={it} />
                  </li>
                ))}
              </ol>
            );
          default:
            return (
              <p key={i} className="mt-5">
                <Inline text={b.text} />
              </p>
            );
        }
      })}
    </>
  );
}
