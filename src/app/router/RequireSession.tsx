import { useRef } from "react";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { LoadingState } from "../../shared/ui/loading-state";
import { useSession } from "../../shared/ui/session";
import { SIGN_IN_PATH, signInPathFor } from "../../pages/sign-in/return-path";
import { SessionExpiredDialog } from "../layout/SessionExpiredDialog";

/**
 * Opens PRISM pages only with a session; without one, Masuk comes back here afterwards. A session
 * that expires while working asks for the password again over the page instead of leaving it.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status, account, ended } = useSession();
  const location = useLocation();
  // Keluar leaves a work page for Masuk without coming back to it.
  const hadSession = useRef(false);
  if (status === "checking")
    return (
      <div className="page">
        <LoadingState label="Menyiapkan ruang kerja" />
      </div>
    );
  if (status === "signed-out")
    return (
      <Navigate
        to={
          hadSession.current
            ? SIGN_IN_PATH
            : signInPathFor(`${location.pathname}${location.search}${location.hash}`)
        }
        replace
      />
    );
  hadSession.current = true;
  return (
    <>
      {children}
      {ended === "SESSION_EXPIRED" && account && <SessionExpiredDialog account={account} />}
    </>
  );
}
