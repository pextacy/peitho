import { t } from "../i18n";
import { useSignedIn } from "../t3n/session";
import { SignIn } from "./SignIn";

/** The whole page when nothing can happen without an account. Signing in and signing up are the same step. */
export function SignInScreen({ why }: { why?: string }) {
  // Known to our server, but the secure session went away with the last page.
  const back = useSignedIn();
  return (
    <section className="signin">
      <header>
        <h1>{back ? t("Sign in again to continue.") : t("Sign in or create an account")}</h1>
        {(back || why) && <p className="lead">{back ? t("Your secure session ended when the page closed.") : why}</p>}
        <p className="hint">{t("There's no password, and a new email address gets a new account.")}</p>
      </header>
      <div className="signin-form"><SignIn alone /></div>
      <div className="table">
        <div className="slip">
          <div>
            <strong>{t("Your email")}</strong>
            <span>{t("Terminal 3 uses it to send you a code. We don't store it.")}</span>
          </div>
        </div>
        <div className="slip">
          <div>
            <strong>{t("Your number")}</strong>
            <span>{t("You seal it in an enclave. The agent cannot see it.")}</span>
          </div>
          <div className="slip-state"><i className="bar" aria-hidden="true" /></div>
        </div>
      </div>
    </section>
  );
}
