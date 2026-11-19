import { CircleNotchIcon } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router";
import type { SignInResult } from "../../shared/kernel/session";
import { Field } from "../../shared/ui/field";
import { LoadingState } from "../../shared/ui/loading-state";
import { PasswordInput } from "../../shared/ui/password-input";
import { signInErrorMessage, useSession } from "../../shared/ui/session";
import { partnerLogos } from "./partner-logos";
import { returnPath } from "./return-path";
import "./sign-in.css";

export default function SignInPage() {
  const session = useSession();
  const [params] = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [missing, setMissing] = useState({ identifier: false, password: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const identifierInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  if (session.status === "checking")
    return (
      <div className="page">
        <LoadingState label="Menyiapkan ruang kerja" />
      </div>
    );
  if (session.status === "signed-in") return <Navigate to={returnPath(params.get("ke"))} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const empty = { identifier: !identifier.trim(), password: !password };
    setMissing(empty);
    setError("");
    if (empty.identifier) return identifierInput.current?.focus();
    if (empty.password) return passwordInput.current?.focus();
    setBusy(true);
    const result = await session
      .signIn(identifier, password)
      .catch((): SignInResult => ({ status: "FAILED", error: "UNREACHABLE" }));
    // On success the session moves this page on to the address it came from.
    if (result.status === "SIGNED_IN") return;
    setBusy(false);
    setPassword("");
    setError(signInErrorMessage(result.error, result.retryAfterSeconds));
    passwordInput.current?.focus();
  }

  return (
    <main className="sign-in" id="main-content">
      <div className="sign-in-panel" data-testid="sign-in-panel">
        <img
          className="sign-in-logo"
          src="/prism-white-expand.svg"
          alt="PRISM"
          width={2172}
          height={724}
        />
        <SignInShapes />
      </div>
      <div className="sign-in-side">
        <section className="sign-in-form" aria-labelledby="sign-in-title">
          <h1 id="sign-in-title">Masuk ke PRISM</h1>
          <form noValidate onSubmit={submit}>
            <Field
              label="Email atau username"
              htmlFor="sign-in-identifier"
              error={missing.identifier ? "Isi email." : undefined}
            >
              <input
                id="sign-in-identifier"
                ref={identifierInput}
                autoFocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                aria-invalid={missing.identifier || undefined}
                aria-describedby={missing.identifier ? "sign-in-identifier-error" : undefined}
                onChange={(event) => {
                  setIdentifier(event.target.value);
                  setMissing((value) => ({ ...value, identifier: false }));
                  setError("");
                }}
              />
            </Field>
            <Field
              label="Password"
              htmlFor="sign-in-password"
              error={missing.password ? "Isi password." : undefined}
            >
              <PasswordInput
                id="sign-in-password"
                ref={passwordInput}
                autoComplete="current-password"
                value={password}
                aria-invalid={missing.password || undefined}
                aria-describedby={missing.password ? "sign-in-password-error" : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setMissing((value) => ({ ...value, password: false }));
                  setError("");
                }}
              />
            </Field>
            <div className="sign-in-forgot">
              <button
                type="button"
                className="inline-link"
                aria-expanded={forgot}
                aria-controls={forgot ? "sign-in-forgot-help" : undefined}
                onClick={() => setForgot((value) => !value)}
              >
                Lupa password?
              </button>
              {forgot && (
                <p id="sign-in-forgot-help">Hubungi Admin PRISM untuk mengatur ulang password.</p>
              )}
            </div>
            {error && (
              <p className="sign-in-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="btn primary sign-in-submit"
              aria-busy={busy}
              disabled={busy}
            >
              {busy && (
                <CircleNotchIcon className="loading-indicator" size={18} aria-hidden="true" />
              )}
              Masuk
            </button>
          </form>
          <p className="sign-in-consent">
            Dengan masuk ke Akun, Anda menyetujui <strong>Ketentuan Layanan</strong> &amp;{" "}
            <strong>Kebijakan Privasi</strong> PRISM.
          </p>
        </section>
        <ul className="sign-in-partners" aria-label="Pihak yang terlibat">
          {partnerLogos.map((logo) => (
            <li key={logo.name}>
              {logo.src ? (
                <img src={logo.src} alt={logo.name} width={logo.width} height={logo.height} />
              ) : (
                <span className="sign-in-partner-pending" role="img" aria-label={logo.name}>
                  {logo.name}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

/** Quiet brand shapes behind the PRISM logo; they carry no meaning. */
function SignInShapes() {
  return (
    <svg
      className="sign-in-shapes"
      viewBox="0 0 640 800"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect className="deep" x="-70" y="440" width="230" height="480" rx="115" />
      <rect className="lifted" x="470" y="310" width="240" height="560" rx="120" />
      <rect className="lifted" x="96" y="112" width="56" height="56" rx="8" />
      <rect className="outline" x="124" y="140" width="56" height="56" rx="8" />
      <circle className="outline" cx="520" cy="150" r="64" />
      <circle className="lifted" cx="340" cy="700" r="14" />
    </svg>
  );
}
