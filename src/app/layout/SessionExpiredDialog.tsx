import * as Dialog from "@radix-ui/react-dialog";
import { CircleNotchIcon } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Account, SignInResult } from "../../shared/kernel/session";
import { Field } from "../../shared/ui/field";
import { PasswordInput } from "../../shared/ui/password-input";
import { signInErrorMessage, useSession } from "../../shared/ui/session";
import "./session-expired.css";

/**
 * Asks for the password again over the page whose session ended. The page stays mounted under
 * it, so unsaved work is still there after signing in again; it cannot be dismissed.
 */
export function SessionExpiredDialog({ account }: { account: Account }) {
  const session = useSession();
  const [password, setPassword] = useState("");
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  // Where the Evaluator was working; the dialog has no trigger for focus to return to.
  const [workingIn] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || leaving) return;
    setError("");
    setMissing(!password);
    if (!password) return passwordInput.current?.focus();
    setBusy(true);
    const result = await session
      .signInAgain(password)
      .catch((): SignInResult => ({ status: "FAILED", error: "UNREACHABLE" }));
    // On success the session closes this dialog.
    if (result.status === "SIGNED_IN") return;
    setBusy(false);
    setPassword("");
    setError(signInErrorMessage(result.error, result.retryAfterSeconds));
    passwordInput.current?.focus();
  }

  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay session-expired-overlay" />
        <Dialog.Content
          className="modal session-expired-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            passwordInput.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (workingIn?.isConnected) workingIn.focus();
          }}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Dialog.Title asChild>
            <h2>Sesi berakhir</h2>
          </Dialog.Title>
          <form noValidate onSubmit={submit}>
            <Field label="Email atau username" htmlFor="session-expired-identifier">
              <input
                id="session-expired-identifier"
                readOnly
                autoComplete="username"
                value={account.email ?? account.username ?? ""}
              />
            </Field>
            <Field
              label="Password"
              htmlFor="session-expired-password"
              error={missing ? "Isi password." : undefined}
            >
              <PasswordInput
                id="session-expired-password"
                ref={passwordInput}
                autoComplete="current-password"
                value={password}
                aria-invalid={missing || undefined}
                aria-describedby={missing ? "session-expired-password-error" : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setMissing(false);
                  setError("");
                }}
              />
            </Field>
            {error && (
              <p className="session-expired-error" role="alert">
                {error}
              </p>
            )}
            {/* While one answer is awaited the other button waits too, or a late answer to
                signing in again could sign the tab back in after Keluar. */}
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={busy || leaving}
                onClick={() => {
                  setLeaving(true);
                  void session.signOut();
                }}
              >
                Keluar
              </button>
              <button
                type="submit"
                className="btn primary"
                aria-busy={busy}
                disabled={busy || leaving}
              >
                {busy && (
                  <CircleNotchIcon className="loading-indicator" size={18} aria-hidden="true" />
                )}
                Masuk
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
