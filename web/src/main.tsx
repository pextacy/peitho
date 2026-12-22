import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./style.css";
import { setLang, t, useLang } from "./i18n";
import { Challenge } from "./pages/Challenge";
import { Home } from "./pages/Home";
import { NewRoom } from "./pages/NewRoom";
import { Room } from "./pages/Room";
import { TractionPage } from "./pages/TractionPage";
import { Link, usePath } from "./router";
import { signOut, useSession } from "./t3n/session";

function Page({ path }: { path: string }) {
  const room = /^\/room\/([0-9a-f]{32})\/?$/.exec(path)?.[1];
  if (room) return <Room key={room} roomId={room} />;
  if (path === "/") return <Home />;
  if (path === "/new") return <NewRoom />;
  if (path === "/challenge") return <Challenge />;
  if (path === "/traction") return <TractionPage />;
  return (
    <section>
      <h1>{t("There's nothing at this address")}</h1>
      <p>{t("If someone sent you a link, check that you copied all of it.")}</p>
      <Link className="button" href="/">{t("Go to the start")}</Link>
    </section>
  );
}

function App() {
  const path = usePath();
  const session = useSession();
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t("Peitho: see if your prices overlap");
  }, [lang]);
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">Peitho</Link>
        <div className="top-actions">
          <button type="button" className="text" lang={lang === "tr" ? "en" : "tr"} onClick={() => setLang(lang === "tr" ? "en" : "tr")}>
            {lang === "tr" ? "English" : "Türkçe"}
          </button>
          {session && <button type="button" className="text" onClick={() => void signOut()}>{t("Sign out")}</button>}
        </div>
      </header>
      <main><Page path={path} /></main>
      <footer>
        <Link href="/challenge">{t("Leak challenge")}</Link>
        <Link href="/traction">{t("Usage")}</Link>
        <span>{t("Test network. Built on Terminal 3.")}</span>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
