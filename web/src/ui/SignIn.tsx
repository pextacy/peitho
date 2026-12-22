import { useRef, useState, type FormEvent } from "react";
import { explain } from "../copy";
import { t } from "../i18n";
import { connect, signInWithEmail } from "../t3n/session";

type Stage = "email" | "sending" | "code" | "checking";

export function SignIn({ why }: { why: string }) {
  const [stage, setStage] = useState<Stage>("email");
  const [problem, setProblem] = useState("");
  const [email, setEmail] = useState("");
  const submitCode = useRef<((code: string) => void) | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    setProblem("");
    setStage("sending");
    try {
      await signInWithEmail(await connect(), email.trim(), () => {
        setStage("code");
        return new Promise((resolve) => {
          submitCode.current = resolve;
        });
      });
    } catch (e) {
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
          submitCode.current?.(String(new FormData(e.currentTarget).get("code")).trim());
        }}
      >
        <label htmlFor="code">{t("Code sent to {email}", { email })}</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required readOnly={stage === "checking"} />
        <button disabled={stage === "checking"}>{stage === "checking" ? t("Checking…") : t("Sign in")}</button>
      </form>
    );
  }
  return (
    <form key="email" onSubmit={(e) => void send(e)}>
      <label htmlFor="email">{t("Your email")}</label>
      <p className="hint">{why} {t("Terminal 3 sends you a code. We don't store your email.")}</p>
      <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <p className="problem" role="alert">{problem}</p>
      <button disabled={stage === "sending"}>{stage === "sending" ? t("Checking the enclave…") : t("Email me a code")}</button>
    </form>
  );
}
