import { lazy, Suspense } from "react";
import { createBrowserRouter, Outlet } from "react-router";
import type { RouteObject } from "react-router";
import { ApplicationProviders } from "../providers/ApplicationProviders";
import { ToastProvider } from "../../shared/ui/toast-provider";
import { LoadingState } from "../../shared/ui/loading-state";
import { SessionProvider } from "../../shared/ui/session";
import type { SessionPort } from "../../shared/kernel/session";
import type { WorkspacePreferencesStorage } from "../../shared/kernel/workspace-preferences";
import { SIGN_IN_PATH } from "../../pages/sign-in/return-path";
import { AppShell } from "../layout/AppShell";
import { RequireSession } from "./RequireSession";
import { preferencesStorage, sessionPort } from "../bootstrap/runtime";
import type { Application } from "../bootstrap/contracts";

const SignInPage = lazy(() => import("../../pages/sign-in/SignInPage"));

/** Masuk is the only page open without a session; every other address goes through the guard. */
export function appRoutes(
  application: Application,
  {
    session,
    preferencesStorage,
  }: { session: SessionPort; preferencesStorage?: WorkspacePreferencesStorage },
): RouteObject[] {
  return [
    {
      element: (
        <SessionProvider port={session}>
          <ApplicationProviders application={application} preferencesStorage={preferencesStorage}>
            <ToastProvider>
              <Outlet />
            </ToastProvider>
          </ApplicationProviders>
        </SessionProvider>
      ),
      children: [
        {
          path: SIGN_IN_PATH,
          element: (
            <Suspense
              fallback={
                <div className="page">
                  <LoadingState label="Menyiapkan ruang kerja" />
                </div>
              }
            >
              <SignInPage />
            </Suspense>
          ),
        },
        {
          path: "*",
          element: (
            <RequireSession>
              <AppShell />
            </RequireSession>
          ),
        },
      ],
    },
  ];
}

export const createAppRouter = (application: Application) =>
  createBrowserRouter(appRoutes(application, { session: sessionPort, preferencesStorage }));
