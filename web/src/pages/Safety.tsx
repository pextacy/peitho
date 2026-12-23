import { useEffect, useState } from "react";
import { getConfig, type Config } from "../api";
import { t } from "../i18n";
import { Link } from "../router";
import { Dangers } from "../ui/Dangers";
import { Screen } from "../ui/Screen";

export function Safety() {
  const [config, setConfig] = useState<Config | null>(null);
  useEffect(() => {
    getConfig().then(setConfig, () => undefined);
  }, []);
  const kept: [string, string][] = [
    [t("Your number"), t("Only in the enclave, until the answer comes back or you withdraw it. Never on our server.")],
    [t("The answer and both account IDs"), t("In the enclave's record of the room, with no automatic deletion. Both sides, our server and the site that sent you, if any, can read the answer.")],
    [t("The deal's title and terms"), t("On our server for 30 days. Anyone with the link can read them.")],
    [t("Chats"), t("On our server for 7 days, and with the AI provider that writes the replies.")],
    [t("Your email"), t("With Terminal 3, for signing in. Not on our server.")],
    [t("Your name"), t("We don't ask for it. A new Terminal 3 account needs one, so we enter “Peitho Guest”.")],
    [t("Invite links and challenge tries"), t("In this browser, so a reload doesn't lose them.")],
  ];
  return (
    <Screen title={t("Safety and data")}>
      <h2>{t("What we keep, and for how long")}</h2>
      <dl className="kept">
        {kept.map(([what, where]) => <div key={what}><dt>{what}</dt><dd>{where}</dd></div>)}
      </dl>
      <p>{t("Terminal 3 also keeps an encrypted record that can only be added to, so we don't promise that every old trace is erased.")}</p>
      <h2>{t("What this can't protect you from")}</h2>
      <Dangers />
      <p>{t("This is a test build on Terminal 3's test network. Don't rely on it for a number that would hurt you if it got out.")}</p>
      <h2>{t("What you can do")}</h2>
      <ul>
        <li><Link href="/account">{t("See or take back the broker's permission")}</Link></li>
        <li><Link href="/rooms">{t("Open one of your rooms to delete it or its chat")}</Link></li>
        <li><Link href="/verify">{t("Check a floor from the leak challenge")}</Link></li>
      </ul>
      {config?.contract && <p className="code">{t("Contract")} {config.contract}<br />{t("Broker")} {config.broker_did}</p>}
    </Screen>
  );
}
