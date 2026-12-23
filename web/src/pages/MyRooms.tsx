import { useEffect, useState } from "react";
import type { MyRoom } from "@peitho/shared";
import { ApiError, api } from "../api";
import { explain } from "../copy";
import { t } from "../i18n";
import { Link } from "../router";
import { useSession } from "../t3n/session";
import { day, stateName } from "../terms";
import { Screen } from "../ui/Screen";
import { SignInScreen } from "../ui/SignInScreen";

export function MyRooms() {
  const session = useSession();
  const [rooms, setRooms] = useState<MyRoom[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    api<{ rooms: MyRoom[] }>("/my/rooms").then(
      (r) => {
        setRooms(r.rooms);
        setSignedOut(false);
        setProblem("");
      },
      (e: unknown) => {
        setRooms(null);
        if (e instanceof ApiError && e.status === 401) setSignedOut(true);
        else setProblem(explain(e));
      },
    );
  }, [session]);

  if (signedOut) return <SignInScreen why={t("We show the rooms of your account.")} />;
  return (
    <Screen title={t("My rooms")} intro={rooms && <>
      <p className="hint">{t("From the last 30 days. Open a room to see its latest state.")}</p>
      <Link className="button" href="/new">{t("Open a deal room")}</Link>
    </>}>
      <p className="problem" role="alert">{problem}</p>
      {!rooms && !problem && <p role="status">{t("Loading…")}</p>}
      {rooms?.length === 0 && <p>{t("You haven't opened or joined a room yet.")}</p>}
      {rooms && rooms.length > 0 && (
        <ul className="rooms">
          {rooms.map((r) => (
            <li key={r.id}>
              <Link href={`/room/${r.id}`}>
                <span>
                  <strong>{r.title}</strong>
                  {r.role === "seller" ? t("You're selling") : t("You're buying")} · {day(r.created_at)}
                </span>
                <span>{stateName(r.state)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
