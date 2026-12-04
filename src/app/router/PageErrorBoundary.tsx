import { Component } from "react";
import type { ReactNode } from "react";
import { isSecondLevelRoute } from "./navigation-level";
import { PageError } from "./PageError";
import { isMissingPageFile, reloadForNewVersion } from "./page-reload";

type State = { failed: false } | { failed: true; reloading: boolean };

/**
 * Catches a page that cannot be drawn, so the shell stays around it. A page file gone after a
 * deploy reloads the tab once for the new version; anything else shows the error page. Opening
 * another address tries the page again.
 */
export class PageErrorBoundary extends Component<{ pathname: string; children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, reloading: isMissingPageFile(error) };
  }

  componentDidCatch(error: unknown) {
    if (isMissingPageFile(error) && !reloadForNewVersion()) {
      this.setState({ failed: true, reloading: false });
    }
  }

  componentDidUpdate(previous: { pathname: string }) {
    if (this.state.failed && previous.pathname !== this.props.pathname) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.state.reloading) return null;
    // Second-level pages are drawn without the shell, so the error page stands alone there.
    return <PageError standalone={isSecondLevelRoute(this.props.pathname)} />;
  }
}
