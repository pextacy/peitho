import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/libre-franklin/wght.css";
import "@fontsource/stix-two-text/400.css";
import "./style.css";
import { LANGS } from "@peitho/shared";
import { LANG_NAMES, isRtl, ready, setLang, t, useLang } from "./i18n";
import { Account } from "./pages/Account";
import { Challenge } from "./pages/Challenge";
import { Home } from "./pages/Home";
import { MyRooms } from "./pages/MyRooms";
import { NewRoom } from "./pages/NewRoom";
import { Room } from "./pages/Room";
import { Safety } from "./pages/Safety";
import { SignInPage } from "./pages/SignInPage";
import { TractionPage } from "./pages/TractionPage";
import { Verify } from "./pages/Verify";
import { Fallback } from "./ui/Fallback";
import { Screen } from "./ui/Screen";
import { Link, navigate, signInPath, usePath } from "./router";
import { signOut, useSignedIn } from "./t3n/session";

function Page({ path }: { path: string }) {
  const room = /^\/room\/([0-9a-f]{32})\/?$/.exec(path)?.[1];
  if (room) return <Room key={room} roomId={room} />;
  if (path === "/") return <Home />;
  if (path === "/signin") return <SignInPage />;
  if (path === "/new") return <NewRoom />;
  if (path === "/challenge") return <Challenge />;
  if (path === "/traction") return <TractionPage />;
  if (path === "/rooms") return <MyRooms />;
  if (path === "/account") return <Account />;
  if (path === "/safety") return <Safety />;
  if (path === "/verify") return <Verify />;
  return (
    <Screen title={t("There's nothing at this address")} intro={<>
      <p>{t("If someone sent you a link, check that you copied all of it.")}</p>
      <Link className="button" href="/">{t("Go to the start")}</Link>
    </>} />
  );
}

/** The tab's name. A room sets its own, because it shows when the answer is in. */
function pageTitle(path: string): string | null {
  if (path.startsWith("/room/")) return null;
  const name = {
    "/signin": t("Sign in"), "/new": t("Open a deal room"), "/challenge": t("Leak challenge"), "/traction": t("Usage"), "/rooms": t("My rooms"),
    "/account": t("Account"), "/safety": t("Safety and data"), "/verify": t("Check a floor"),
  }[path];
  return name ? `${name} · Peitho` : t("Peitho: see if your prices overlap");
}

function App() {
  const path = usePath();
  const signedIn = useSignedIn();
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl(lang) ? "rtl" : "ltr";
    const title = pageTitle(path);
    if (title) document.title = title;
  }, [lang, path]);
  const [stuck, setStuck] = useState(false);
  async function leave() {
    setStuck(false);
    try {
      await signOut();
      navigate("/");
    } catch {
      setStuck(true);
    }
  }
  // A new page without a reload is silent to a screen reader unless the focus moves to it.
  const main = useRef<HTMLElement>(null);
  const shown = useRef(path);
  useEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    // The sign-in page has already put it in the email field.
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
  }, [path]);
  return (
    <>
      <header className="top">
        <Link href="/" className="brand"><img src="/favicon.png" alt="" width="40" height="40" />Peitho</Link>
        <div className="top-actions">
          {signedIn ? (
            <>
              <Link href="/rooms">{t("My rooms")}</Link>
              <Link href="/account">{t("Account")}</Link>
              <button type="button" className="text" onClick={() => void leave()}>{t("Sign out")}</button>
            </>
          ) : path !== "/signin" && <Link href={signInPath(path === "/" ? path : location.pathname + location.search)}>{t("Sign in")}</Link>}
        </div>
        {stuck && signedIn && <p className="problem" role="alert">{t("You're still signed in on this device. Check your connection, then sign out again.")}</p>}
      </header>
      <main ref={main} tabIndex={-1} className={path === "/" ? "wide" : undefined}><Fallback key={path}><Page path={path} /></Fallback></main>
      <footer>
        <Link href="/challenge">{t("Leak challenge")}</Link>
        <Link href="/traction">{t("Usage")}</Link>
        <Link href="/safety">{t("Safety and data")}</Link>
        <div className="footer-end">
          <span>{t("Test network. Built on Terminal 3.")}</span>
          {/* The select lies invisibly over the name, so it is only as wide as the language shown. */}
          <span className="lang">
            <span aria-hidden="true">{LANG_NAMES[lang]}</span>
            <select aria-label={t("Language")} value={lang} onChange={(e) => void setLang(LANGS.find((l) => l === e.target.value) ?? "en")}>
              {LANGS.map((l) => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}
            </select>
          </span>
        </div>
      </footer>
    </>
  );
}

void ready.then(() => createRoot(document.getElementById("root")!).render(<App />));
