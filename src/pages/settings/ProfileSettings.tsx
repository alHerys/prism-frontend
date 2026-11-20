import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import type { FormEvent } from "react";
import type { Account } from "../../shared/kernel/session";
import type {
  WorkspaceProfile,
  WorkspaceTimeZone,
} from "../../shared/kernel/workspace-preferences";
import { initials } from "../../shared/formatting/initials";

const timeZones = [
  ["Asia/Jakarta", "Jakarta — Asia/Jakarta"],
  ["Europe/London", "London — Europe/London"],
  ["Africa/Lagos", "Lagos — Africa/Lagos"],
  ["America/New_York", "New York — America/New_York"],
];

export function ProfileSettings({
  account,
  draft,
  changeTimeZone,
  dirty,
  submit,
  discard,
}: {
  account: Pick<Account, "name" | "email" | "username">;
  draft: WorkspaceProfile;
  changeTimeZone: (timeZone: WorkspaceTimeZone) => void;
  dirty: boolean;
  submit: (event: FormEvent<HTMLFormElement>) => void;
  discard: () => void;
}) {
  // An Akun without an email is the Admin PRISM, who signs in with a username.
  const [identityLabel, identity] =
    account.email === null ? ["Username", account.username ?? ""] : ["Email", account.email];

  return (
    <section className="settings-card" aria-labelledby="profile-heading">
      <header className="settings-profile-identity settings-section-heading">
        <span className="settings-avatar" aria-hidden="true">
          {initials(account.name)}
        </span>
        <div>
          <h2 id="profile-heading">Profil</h2>
          <p>Nama dan {identityLabel.toLocaleLowerCase("id-ID")} berasal dari Akun Anda.</p>
        </div>
      </header>
      <form onSubmit={submit}>
        <div className="settings-profile-fields">
          <dl className="settings-account">
            <div className="field">
              <dt>Nama lengkap</dt>
              <dd>{account.name}</dd>
            </div>
            <div className="field">
              <dt>{identityLabel}</dt>
              <dd>{identity}</dd>
            </div>
          </dl>
          <div className="field">
            <label htmlFor="profile-timezone">Zona waktu</label>
            <span className="settings-select">
              <select
                id="profile-timezone"
                name="timeZone"
                value={draft.timeZone}
                onChange={(event) => changeTimeZone(event.target.value as WorkspaceTimeZone)}
              >
                {timeZones.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <CaretDown size={16} aria-hidden="true" />
            </span>
          </div>
        </div>
        <footer className="settings-profile-actions">
          {dirty && <p>Perubahan profil belum disimpan.</p>}
          <div>
            <button className="btn" type="button" disabled={!dirty} onClick={discard}>
              Batalkan perubahan
            </button>
            <button className="btn primary" type="submit" disabled={!dirty}>
              Simpan perubahan
            </button>
          </div>
        </footer>
      </form>
    </section>
  );
}
