import { Component, type ReactNode } from "react";
import { explain } from "../copy";
import { t } from "../i18n";

/** Keeps a fault in one page from leaving the whole screen blank. The cause is not shown or sent anywhere. */
export class Fallback extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <section className="screen">
        <header>
          <p role="alert">{explain(null)}</p>
          <a className="button" href="/">{t("Go to the start")}</a>
        </header>
      </section>
    );
  }
}
