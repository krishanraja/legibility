import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { LONGEST_FILE, type AskedAbout, type BasketSetting } from "@/lib/api/basket-setting";
import {
  doneWords,
  messageFor,
  nextWords,
  otherAddressNote,
  settingWords,
} from "@/lib/setting-view";
import { Command } from "@/components/docs/Command";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** What the panel shows for a shop we have not tested: the check at work, its result, or why not. */
export type Checking =
  | { kind: "checking"; shop: string }
  | { kind: "setting"; setting: BasketSetting; asked: AskedAbout; pasted?: boolean }
  | { kind: "failed"; shop: string; message: string };

/** Reads the settings the reader pasted and shows the result. False when they are not settings. */
type OnPaste = (asked: AskedAbout, text: string) => boolean;

/** One shop's basket setting, read on the spot. It has the same frame as the result of a full test. */
export function SettingSheet({ checking, onPaste }: { checking: Checking; onPaste: OnPaste }) {
  if (checking.kind === "setting") return <Result {...checking} onPaste={onPaste} />;
  const failed = checking.kind === "failed";
  return (
    <article className="sheet" aria-label={`Check of ${checking.shop}`} aria-busy={!failed}>
      <header className="verdict">
        <p className="v-shop">{checking.shop}</p>
        <h2 className="v-head" id="verdict-head" tabIndex={-1}>
          {failed ? "The check did not run." : "We are reading this shop\u2019s settings."}
        </h2>
        <p className="v-sub">{failed ? checking.message : "This can take up to ten seconds."}</p>
      </header>
    </article>
  );
}

function Result({
  setting,
  asked,
  pasted = false,
  onPaste,
}: {
  setting: BasketSetting;
  asked: AskedAbout;
  pasted?: boolean;
  onPaste: OnPaste;
}) {
  const words = settingWords(setting);
  const note = otherAddressNote(setting);
  const message = messageFor(setting);
  const next = nextWords(setting);
  const one = setting.lines.length === 1;
  return (
    <article className="sheet" aria-label={`Basket setting of ${setting.shop}`}>
      <header className="verdict">
        <p className="v-shop">{setting.shop}</p>
        <h2 className="v-head" id="verdict-head" tabIndex={-1}>
          {words.headline}
        </h2>
        {words.sub.map((sentence) => (
          <p className="v-sub" key={sentence}>
            {sentence}
          </p>
        ))}
      </header>

      {next && (
        <section className="part setting-part" aria-labelledby="part-next">
          <h3 className="part-name" id="part-next">
            If this is your shop
          </h3>
          <p>{next}</p>
          {message ? (
            <details className="disclosure web-team">
              <summary>
                See a message you can send to your web team
                <Plus aria-hidden />
              </summary>
              <Command text={message} label="this message" />
            </details>
          ) : (
            <p>
              <a href="#own-shop">See what else to check</a>
            </p>
          )}
        </section>
      )}

      {setting.lines.length > 0 && setting.read_at && (
        <section className="part setting-part" aria-labelledby="part-lines">
          <h3 className="part-name" id="part-lines">
            Where we found this
          </h3>
          <p className="small-print">
            Shops publish a settings file for automated visitors, such as search engines and AI
            assistants. {one ? "This line is" : "These lines are"} in this shop’s file. A web team
            will know what {one ? "it means" : "they mean"}.
          </p>
          <ul>
            {setting.lines.map((line) => (
              <li key={line}>
                <code>{line}</code>
              </li>
            ))}
          </ul>
          <p className="small-print">
            <a href={setting.read_at} rel="noopener noreferrer nofollow">
              See the whole file
            </a>
          </p>
        </section>
      )}

      {setting.why && setting.why !== "no_site" && setting.why !== "some_parts" && (
        <PasteSettings key={asked.host} asked={asked} onPaste={onPaste} />
      )}

      {note && <p className="part untried small-print">{note}</p>}

      {setting.read_at && <p className="part untried small-print">{doneWords(setting, pasted)}</p>}
    </article>
  );
}

/** The way on when a shop turns our program away: its owner opens the file and pastes it here. */
function PasteSettings({ asked, onPaste }: { asked: AskedAbout; onPaste: OnPaste }) {
  const [wrong, setWrong] = useState("");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("settings") ?? "");
    if (onPaste(asked, text)) return;
    setWrong(
      text.trim()
        ? "We could not read this as a settings file. Please check that you copied the whole page, with every line on its own line. If you did, ask your web team to look at the file."
        : "Please paste the text of the page first.",
    );
    e.currentTarget.querySelector("textarea")?.focus();
  };
  return (
    <section className="part setting-part" aria-labelledby="part-paste">
      <h3 className="part-name" id="part-paste">
        You can still get a result
      </h3>
      <ol className="paste-steps">
        <li>
          Open{" "}
          <a href={`https://${asked.host}/robots.txt`} target="_blank" rel="noopener noreferrer">
            {asked.host}/robots.txt
            <span className="sr-only"> in a new tab</span>
          </a>{" "}
          in your browser. It is a page of plain text. If it says that the page cannot be found, the
          shop has no settings file, so it does not ask anybody to stay out.
        </li>
        <li>
          <label htmlFor="settings-text">Copy the whole page and paste it here.</label>
        </li>
      </ol>
      <form onSubmit={submit} noValidate>
        <Textarea
          id="settings-text"
          name="settings"
          rows={4}
          maxLength={LONGEST_FILE + 1}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={wrong ? true : undefined}
          aria-describedby="settings-wrong settings-kept"
        />
        <p className="hint small-print" id="settings-wrong" role="status">
          {wrong}
        </p>
        <Button type="submit">Read it</Button>
        <p className="small-print" id="settings-kept">
          This page reads the text in your browser and does not send it to us.
        </p>
      </form>
    </section>
  );
}
