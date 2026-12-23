import { useEffect, useMemo, useState, type FormEvent } from "react";
import { EXTRAS, MODES, ROLES, UNITS, currencies, mentionsAmount, parseMinor, separators, type Extra, type Mode, type Role, type Unit } from "@peitho/shared";
import { api } from "../api";
import { explain } from "../copy";
import { lang, t } from "../i18n";
import { markOwn, saveInvite } from "../invites";
import { navigate } from "../router";
import { grantBroker, openRoom } from "../t3n/contract";
import { ROOM_COST, ensureCredits, useSession } from "../t3n/session";
import { extraName, perUnit, termsLink } from "../terms";
import { Action, Share } from "../ui/Action";
import { Screen } from "../ui/Screen";
import { SignIn } from "../ui/SignIn";
import { SignInScreen } from "../ui/SignInScreen";
import { Terms } from "../ui/Terms";

const pick = <T extends string>(all: readonly T[], value: string | null, fallback: T): T =>
  all.find((v) => v === value) ?? fallback;

export function NewRoom() {
  // An AI assistant can link here with the terms filled in. See scripts/mcp.ts.
  const start = useMemo(() => new URLSearchParams(location.search), []);
  const session = useSession();
  const [role, setRole] = useState<Role>(pick(ROLES, start.get("role"), "seller"));
  const [title, setTitle] = useState(start.get("title")?.slice(0, 120) ?? "");
  const [currency, setCurrency] = useState(pick(currencies, start.get("currency"), "USD"));
  const [unit, setUnit] = useState<Unit>(pick(UNITS, start.get("unit"), "total"));
  const [mode, setMode] = useState<Mode>(pick(MODES, start.get("mode"), "signal"));
  const [step, setStep] = useState(() => (start.get("step") ?? "50").replace(".", separators(lang()).decimal));
  const [extras, setExtras] = useState<Extra[]>(() => {
    const asked = (start.get("also") ?? "").split(",");
    return EXTRAS.filter((e) => asked.includes(e));
  });
  const [ready, setReady] = useState(false);
  const [rateLink, setRateLink] = useState("");
  const platformId = start.get("platform");
  const [platform, setPlatform] = useState("");
  useEffect(() => {
    if (platformId) api<{ name: string }>(`/platforms/${encodeURIComponent(platformId)}`).then((p) => setPlatform(p.name), (e: unknown) => setProblem(explain(e)));
  }, [platformId]);
  const [fromRateLink] = useState(start.has("rate"));
  const [problem, setProblem] = useState("");
  const [opened, setOpened] = useState<{ roomId: string; inviteSecret: string } | null>(null);

  function termsOk(): boolean {
    const wrong =
      title.trim().length < 3 ? t("Describe the deal in a few words.")
      : mentionsAmount(title) ? t("Leave numbers out of the title. Anyone with the link can read it.")
      : mode === "fair_draw" && parseMinor(step, currency, lang()) === null ? t("Enter a price step, such as 50.")
      : "";
    setProblem(wrong);
    return wrong === "";
  }
  function check(event: FormEvent) {
    event.preventDefault();
    if (termsOk()) setReady(true);
  }

  /** The visitor gets the other side. The link carries terms only, never a limit. */
  function makeRateLink() {
    if (!termsOk()) return;
    setRateLink(location.origin + termsLink({
      rate: true, role: role === "seller" ? "buyer" : "seller", title: title.trim(), currency, unit, mode, extras,
      step: mode === "fair_draw" ? parseMinor(step, currency, lang())! : 1,
    }));
  }

  async function open() {
    if (!session) return;
    await ensureCredits(session, ROOM_COST);
    // Kept between tries, so a failure further down does not open a second room.
    const room = opened ?? (await openRoom(session, { role, currency, unit, mode, extras, step: mode === "fair_draw" ? parseMinor(step, currency, lang())! : 1 }));
    setOpened(room);
    saveInvite(room.roomId, room.inviteSecret);
    markOwn(room.roomId);
    await grantBroker(session);
    await api("/rooms", {
      room_id: room.roomId, title: title.trim(),
      // Only after the page has named the platform to this person.
      ...(platformId && platform ? { platform: { id: platformId, ...(start.get("ref") ? { ref: start.get("ref") } : {}) } } : {}),
    });
    navigate(`/room/${room.roomId}`);
  }

  // Someone who arrives with terms filled in sees them first. Anyone else would only lose a form they typed.
  if (!session && !ready && !start.has("title")) return <SignInScreen why={t("You need an account so only you can seal your side.")} />;

  if (ready) {
    return (
      <Screen title={title} intro={<>
        <p><strong>{role === "seller" ? t("You're selling") : t("You're buying")}</strong></p>
        <Terms terms={{ currency, unit, mode, extras, step: mode === "fair_draw" ? parseMinor(step, currency, lang()) ?? 1 : 1 }} />
      </>}>
        {!session ? (
          <SignIn why={t("You need an account so only you can seal your side.")} />
        ) : (
          <>
            <h2>{t("Let the broker check for a match")}</h2>
            <p>{t("It can ask the enclave whether your ranges overlap, for 14 days. It cannot see your number, seal one or change one.")}</p>
            {platform && <p className="note">{t("{name} sent you here. It can read this room's status and answer. It never sees your number.", { name: platform })}</p>}
            <Action run={open} busy={t("Opening the room…")} slow={t("The first time can take a minute or two. Keep this page open.")}>{t("Allow and open the room")}</Action>
          </>
        )}
        {!opened && <button type="button" className="quiet" onClick={() => setReady(false)}>{t("Change the terms")}</button>}
      </Screen>
    );
  }

  return (
    <Screen title={t("Open a deal room")} intro={fromRateLink && (
      <p className="note">{t("Someone sent you these terms so you can compare prices. Open the room, seal your number, then send them the invite link.")}</p>
    )}>
      <form onSubmit={check} onChange={() => setRateLink("")}>
        <fieldset>
          <legend>{t("Your side")}</legend>
          <div className="choices">
            <label><input type="radio" name="role" checked={role === "seller"} onChange={() => setRole("seller")} /> {t("I'm selling")}</label>
            <label><input type="radio" name="role" checked={role === "buyer"} onChange={() => setRole("buyer")} /> {t("I'm buying")}</label>
          </div>
        </fieldset>

        <label htmlFor="title">{t("What's the deal?")}</label>
        <p className="hint" id="title-hint">{t("Anyone with the link can read this. Don't put a price in it.")}</p>
        <input id="title" value={title} maxLength={120} placeholder={t("Website redesign for the bakery")} aria-describedby="title-hint" onChange={(e) => setTitle(e.target.value)} required />

        <div className="pair">
          <div>
            <label htmlFor="currency">{t("Currency")}</label>
            <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {/* TRY is not offered, but a link that already names it must keep it. */}
              {currencies.filter((c) => c !== "TRY" || c === currency).map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="unit">{t("Price is")}</label>
            <select id="unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {(["total", "hour", "day", "month"] as const).map((u) => <option key={u} value={u}>{perUnit(u)}</option>)}
            </select>
          </div>
        </div>

        <fieldset>
          <legend>{t("What you both learn")}</legend>
          <label className="option">
            <input type="radio" name="mode" checked={mode === "signal"} onChange={() => setMode("signal")} />
            <span><strong>{t("Whether you overlap")}</strong>{t("Yes or no, and nothing else.")}</span>
          </label>
          <label className="option">
            <input type="radio" name="mode" checked={mode === "fair_draw"} onChange={() => setMode("fair_draw")} />
            <span><strong>{t("A fair price too")}</strong>{t("If you overlap, the enclave draws a random price that suits you both. It isn't the midpoint, which would give your number away.")}</span>
          </label>
        </fieldset>
        {mode === "fair_draw" && (
          <>
            <label htmlFor="step">{t("Round the price to steps of")}</label>
            <input id="step" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} />
          </>
        )}
        <fieldset>
          <legend>{t("Also compare")}</legend>
          <div className="choices">
            {EXTRAS.map((e) => (
              <label key={e}>
                <input type="checkbox" checked={extras.includes(e)} onChange={() => setExtras(EXTRAS.filter((x) => (x === e) !== extras.includes(x)))} /> {extraName(e)}
              </label>
            ))}
          </div>
          {extras.length > 0 && <p className="hint">{t("You get one answer for everything together. If it's no, it doesn't say which part didn't fit.")}</p>}
        </fieldset>
        <p className="problem" role="alert">{problem}</p>
        <button>{t("Continue")}</button>
      </form>
      {!fromRateLink && (
        <details>
          <summary>{t("Asked for your price often? Make a rate link")}</summary>
          <p>{t("Put it on your site or in your profile. Each person who opens it gets a new room with these terms and sends you the invite. You seal your number again each time, so nobody can keep testing the same one.")}</p>
          {rateLink ? <Share url={rateLink} label={t("Share the rate link")} /> : (
            <button type="button" className="quiet" onClick={makeRateLink}>{t("Make a rate link from these terms")}</button>
          )}
        </details>
      )}
    </Screen>
  );
}
