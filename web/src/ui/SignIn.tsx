import { useEffect, useRef, useState, type FormEvent } from "react";
import { explain } from "../copy";
import { t } from "../i18n";
import { connect, signInWithEmail } from "../t3n/session";

type Stage = "email" | "sending" | "code" | "checking";

const RESEND_SECS = 30;

/** `alone` is for the sign-in page, which says the rest next to the form. */
export function SignIn({ why = "", alone = false }: { why?: string; alone?: boolean }) {
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);
  const [stage, setStage] = useState<Stage>("email");
  const [problem, setProblem] = useState("");
  const [email, setEmail] = useState("");
  const submitCode = useRef<((code: string) => void) | null>(null);
  /** Counts tries, so one the user left cannot change the page when it ends. */
  const current = useRef(0);
  const dropCode = useRef<((e: Error) => void) | null>(null);
  function startOver() {
    current.current++;
    dropCode.current?.(new Error("cancelled"));
    setStage("email");
  }

  async function send() {
    const mine = ++current.current;
    setProblem("");
    setStage("sending");
    try {
      await signInWithEmail(await connect(), email.trim(), () => {
        setStage("code");
        setResendIn(RESEND_SECS);
        return new Promise((resolve, reject) => {
          submitCode.current = resolve;
          dropCode.current = reject;
        });
      });
    } catch (e) {
      if (mine !== current.current) return;
      setProblem(explain(e));
      setStage("email");
    }
  }

  if (stage === "code" || stage === "checking") {
    return (
      <form
        key="code"
        onSubmit={(e) => {
          e.preventDefault();
          setStage("checking");
          submitCode.current?.(String(new FormData(e.currentTarget).get("code")).replace(/\s/g, ""));
        }}
      >
        <label htmlFor="code">{t("Code sent to {email}", { email })}</label>
        <p className="hint">{t("The code works for one minute, so keep this page open. If you don't see the email, check your spam folder.")}</p>
        <input id="code" className="code-input" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required readOnly={stage === "checking"} />
        <button disabled={stage === "checking"}>{stage === "checking" ? t("Checking…") : t("Sign in")}</button>
        {stage === "code" && (
          <>
            <button type="button" className="quiet" disabled={resendIn > 0} onClick={() => { startOver(); void send(); }}>
              {resendIn > 0 ? t("Send a new code in {n} s", { n: resendIn }) : t("Send a new code")}
            </button>
            <button type="button" className="quiet" onClick={startOver}>{t("Use another email")}</button>
          </>
        )}
      </form>
    );
  }
  return (
    <form key="email" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor="email">{t("Your email")}</label>
      {!alone && <p className="hint">{why} {t("Terminal 3 sends you a code. We don't store your email.")}</p>}
      <input id="email" type="email" autoComplete="email" autoFocus={alone} readOnly={stage === "sending"} value={email} onChange={(e) => setEmail(e.target.value)} required />
      <p className="problem" role="alert">{problem}</p>
      <button disabled={stage === "sending"}>{stage === "sending" ? t("Checking the enclave…") : t("Email me a code")}</button>
    </form>
  );
}
