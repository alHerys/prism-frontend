import { createBrowserRouter, Outlet } from "react-router";
import type { RouteObject } from "react-router";
import { ApplicationProviders } from "../providers/ApplicationProviders";
import { ToastProvider } from "../../shared/ui/toast-provider";
import { SpreadsheetReadingsProvider } from "../../modules/documents/presentation/binding";
import { SessionProvider } from "../../shared/ui/session";
import type { SessionPort } from "../../shared/kernel/session";
import type { WorkspacePreferencesStorage } from "../../shared/kernel/workspace-preferences";
import { SIGN_IN_PATH } from "../../pages/sign-in/return-path";
import SignInPage from "../../pages/sign-in/SignInPage";
import { AppShell } from "../layout/AppShell";
import { LoadProblemToast } from "../layout/LoadProblemToast";
import { RequireSession } from "./RequireSession";
import { AppError } from "./AppError";
import { loadProblems, preferencesStorage, sessionPort } from "../bootstrap/runtime";
import type { LoadProblems } from "../bootstrap/load-problems";
import type { Application } from "../bootstrap/contracts";

/** Masuk is the only page open without a session; every other address goes through the guard. */
export function appRoutes(
  application: Application,
  {
    session,
    preferencesStorage,
    loadProblems,
  }: {
    session: SessionPort;
    preferencesStorage?: WorkspacePreferencesStorage;
    loadProblems?: LoadProblems;
  },
): RouteObject[] {
  return [
    {
      errorElement: <AppError />,
      element: (
        <SessionProvider port={session}>
          <ApplicationProviders application={application} preferencesStorage={preferencesStorage}>
            <ToastProvider>
              <LoadProblemToast problems={loadProblems} />
              <Outlet />
            </ToastProvider>
          </ApplicationProviders>
        </SessionProvider>
      ),
      children: [
        {
          path: SIGN_IN_PATH,
          element: <SignInPage />,
        },
        {
          path: "*",
          element: (
            <RequireSession>
              {/* Readings of the signed-in pages go on whatever page is open, and stop on signing out. */}
              <SpreadsheetReadingsProvider>
                <AppShell />
              </SpreadsheetReadingsProvider>
            </RequireSession>
          ),
        },
      ],
    },
  ];
}

export const createAppRouter = (application: Application) =>
  createBrowserRouter(
    appRoutes(application, { session: sessionPort, preferencesStorage, loadProblems }),
  );
