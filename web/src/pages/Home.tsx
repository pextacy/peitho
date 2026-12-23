import { money, t } from "../i18n";
import { Link } from "../router";
import { Dangers } from "../ui/Dangers";

/** A sentence whose number is shown for a moment, then covered. Theo and Anna are made up. */
function Sealed({ text, example }: { text: string; example: string }) {
  const [before, after = ""] = text.split("{n}");
  // A full stop stays with its bar; words after it may wrap.
  const stop = /^[.。।]?/.exec(after)![0];
  return (
    <span className="line">
      {before}<span className="keep"><i className="bar" aria-hidden="true">{example}</i><span className="sr">{t("Sealed")}</span>{stop}</span>{after.slice(stop.length)}{" "}
    </span>
  );
}

export function Home() {
  return (
    <>
      <section className="hero">
        <h1>
          <Sealed text={t("Theo will pay up to {n}.")} example={money(500_000, "USD")} />
          <Sealed text={t("Anna wants at least {n}.")} example={money(420_000, "USD")} />
          <span className="line deal">{t("They have a deal.")}</span>
        </h1>
        <p className="lead">{t("Find out if your prices overlap without showing yours.")}</p>
        <div className="buttons">
          <Link className="button" href="/new">{t("Open a deal room")}</Link>
          <Link href="/challenge">{t("Try to make the agent leak")}</Link>
        </div>
      </section>

      <section className="goddess">
        <div>
          <img src="/goddess.webp" alt="" width="900" height="900" />
          <div>
            <h2>{t("You can't persuade Persuasion")}</h2>
            <p>{t("Peitho is named after the Greek goddess of persuasion. An AI agent that knows your limit can be talked out of it, so this one never knows.")}</p>
          </div>
        </div>
      </section>

      <section className="about">
        <h2>{t("You each seal a number")}</h2>
        <p>{t("It goes encrypted from your browser to a Terminal 3 enclave.")}</p>
        <h2>{t("The agent asks one question")}</h2>
        <p>{t("Is there a deal? It never sees either number.")}</p>
        <h2>{t("You both get the answer")}</h2>
        <p>{t("Both numbers are deleted when it comes back.")}</p>
        <h2>{t("What this can't protect you from")}</h2>
        <div>
          <Dangers />
          <Link href="/safety">{t("What we keep, and for how long")}</Link>
        </div>
      </section>
    </>
  );
}
