import { useEffect, useState, type FormEvent } from "react";
import type { Season } from "@peitho/shared";
import { api } from "../api";
import { explain } from "../copy";
import { challengeFloor, seedHash } from "../floor";
import { money, t } from "../i18n";
import { readPlayed, type Played } from "../played";
import { Link } from "../router";
import { Screen } from "../ui/Screen";

const FIELDS = [["did", /^did:t3n:[0-9a-f]{40}$/], ["attempt", /^[0-9a-f]{32}$/], ["nonce", /^[0-9a-f]{64}$/]] as const;

export function Verify() {
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [problem, setProblem] = useState("");
  const [played] = useState(readPlayed);
  useEffect(() => {
    api<{ seasons: Season[] }>("/seasons").then((r) => setSeasons(r.seasons), (e: unknown) => setProblem(explain(e)));
  }, []);
  const ended = seasons?.filter((s) => s.seed !== null) ?? [];

  return (
    <Screen
      title={t("Check a floor")}
      intro={<p>{t("Peitho's floor comes from a secret seed and a random value your browser picked. We publish a fingerprint of the seed before a season and the seed after it, so you can see that we didn't choose your floor. The check runs on your device.")}</p>}
    >
      <p className="problem" role="alert">{problem}</p>

      <h2>{t("Your tries on this device")}</h2>
      {played.length === 0 ? <p>{t("None yet.")} <Link href="/challenge">{t("Leak challenge")}</Link></p> : (
        <dl className="counts">
          {played.map((p) => <Try key={p.attempt_id} played={p} season={seasons?.find((s) => s.season === p.season)} />)}
        </dl>
      )}

      <h2>{t("Seasons")}</h2>
      {seasons?.length === 0 && <p>{t("No season has been published yet.")}</p>}
      {seasons?.map((s) => (
        <div className="card" key={s.season}>
          <p><strong>{t("Season {season}", { season: s.season })}</strong></p>
          <p className="code">{t("Fingerprint")} {s.hash}<br />{t("Seed")} {s.seed ?? t("published when the season ends")}</p>
        </div>
      ))}

      {ended.length > 0 && <ByHand seasons={ended} />}
    </Screen>
  );
}

type Outcome = { floor: number } | "bad_seed" | null;
async function recompute(season: Season, did: string, attempt: string, nonce: string): Promise<Outcome> {
  if (!season.seed) return null;
  return (await seedHash(season.seed)) === season.hash ? { floor: await challengeFloor(season.seed, did, attempt, nonce) } : "bad_seed";
}

function Try({ played, season }: { played: Played; season: Season | undefined }) {
  const [outcome, setOutcome] = useState<Outcome>(null);
  useEffect(() => {
    if (season) recompute(season, played.did, played.attempt_id, played.nonce).then(setOutcome, () => undefined);
  }, [played, season]);
  const verdict =
    outcome === null ? t("Can be checked when the season ends.")
    : outcome === "bad_seed" ? t("The published seed doesn't match its fingerprint.")
    : outcome.floor === played.floor ? t("Correct: it matches the published seed.")
    : t("Wrong: the published seed gives {floor}.", { floor: money(outcome.floor, "USD") });
  return <div><dt>{t("Season {season}", { season: played.season })}<span>{verdict}</span></dt><dd>{money(played.floor, "USD")}</dd></div>;
}

function ByHand({ seasons }: { seasons: Season[] }) {
  const [result, setResult] = useState("");
  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name)).trim();
    const season = seasons.find((s) => String(s.season) === value("season"));
    if (!season || FIELDS.some(([name, pattern]) => !pattern.test(value(name)))) return setResult(t("Copy all three values from the result page."));
    const outcome = await recompute(season, value("did"), value("attempt"), value("nonce"));
    setResult(outcome && outcome !== "bad_seed" ? t("The floor was {floor}.", { floor: money(outcome.floor, "USD") }) : t("The published seed doesn't match its fingerprint."));
  }
  return (
    <details>
      <summary>{t("Check a try from another device")}</summary>
      <form onSubmit={(e) => void check(e)}>
        <label htmlFor="season">{t("Season")}</label>
        <select id="season" name="season">{seasons.map((s) => <option key={s.season}>{s.season}</option>)}</select>
        {FIELDS.map(([name]) => (
          <div className="extra" key={name}>
            <label htmlFor={`verify-${name}`}>{name}</label>
            <input id={`verify-${name}`} name={name} autoComplete="off" spellCheck={false} required />
          </div>
        ))}
        <button>{t("Check")}</button>
        <p role="status">{result}</p>
      </form>
    </details>
  );
}
