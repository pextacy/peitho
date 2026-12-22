import { t } from "../i18n";
import { Link } from "../router";
import { Slips } from "../ui/Slips";

export function Home() {
  return (
    <>
      <section className="hero">
        <h1>{t("Find out if your prices overlap without showing yours.")}</h1>
        <Slips
          left={{ who: t("Mina, designer"), detail: t("won't go below her number"), state: "sealed" }}
          right={{ who: t("Theo, client"), detail: t("won't go above his"), state: "sealed" }}
          answer="overlap"
        >
          <strong>{t("Your ranges overlap.")}</strong> {t("That is all either of them learns.")}
        </Slips>
        <div className="buttons">
          <Link className="button" href="/new">{t("Open a deal room")}</Link>
          <Link className="button quiet" href="/challenge">{t("Try to make the agent leak")}</Link>
        </div>
      </section>

      <section>
        <h2>{t("You can't persuade Persuasion")}</h2>
        <p>
          {t("Peitho is named after the Greek goddess of persuasion. An AI agent that knows your limit can be talked out of it, so this one never knows. You each seal a number in a Terminal 3 enclave. The agent asks one question, is there a deal, and both numbers are deleted when the answer comes back.")}
        </p>
      </section>

      <section>
        <h2>{t("What this can't protect you from")}</h2>
        <ul>
          <li>{t("We serve this page. If someone changed its code, it could copy what you type. The source is public so it can be checked.")}</li>
          <li>{t("We own the contract, and could replace it with a different version.")}</li>
          <li>{t("An answer is information. Each round tells both sides one more thing.")}</li>
          <li>{t("People can seal a number they don't mean. A match is not a contract.")}</li>
        </ul>
      </section>
    </>
  );
}
