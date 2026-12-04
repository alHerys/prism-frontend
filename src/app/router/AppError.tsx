import { PageError } from "./PageError";

/** Stands in for the whole app when something outside a page fails, in place of the router's own developer screen. */
export function AppError() {
  return (
    <main className="page-error-app" id="main-content">
      <PageError standalone />
    </main>
  );
}
