import { t } from "../i18n";

export const Dangers = () => (
  <ul>
    <li>{t("We serve this page. If someone changed its code, it could copy what you type. The source is public so it can be checked.")}</li>
    <li>{t("We own the contract, and could replace it with a different version.")}</li>
    <li>{t("An answer is information. Each round tells both sides one more thing.")}</li>
    <li>{t("People can seal a number they don't mean. A match is not a contract.")}</li>
  </ul>
);
