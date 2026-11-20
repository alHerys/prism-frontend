import * as Tabs from "@radix-ui/react-tabs";
import { Bell } from "@phosphor-icons/react/dist/csr/Bell";
import { Users } from "@phosphor-icons/react/dist/csr/Users";
import { useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import type {
  WorkspaceProfile,
  WorkspaceTimeZone,
} from "../../shared/kernel/workspace-preferences";
import { Modal } from "../../shared/ui/modal";
import { useWorkspacePreferences } from "../../shared/ui/workspace-preferences";
import { useSession } from "../../shared/ui/session";
import "./settings.css";
import { NotificationSettings } from "./NotificationSettings";
import { ProfileSettings } from "./ProfileSettings";
import { useUnsavedProfile } from "./useUnsavedProfile";

const sections = [
  { value: "profile", label: "Profil", Icon: Users },
  { value: "notifications", label: "Notifikasi", Icon: Bell },
];
function subscribeLayout(listener: () => void) {
  const media = window.matchMedia("(max-width: 1023px)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export default function SettingsPage() {
  const { preferences, persistence, storageIssue, saveProfile, setNotification } =
    useWorkspacePreferences();
  const [tab, setTab] = useState("profile");
  const { account } = useSession();
  const [draft, setDraft] = useState<WorkspaceProfile>(() => ({ ...preferences.profile }));
  const [saved, setSaved] = useState(false);
  const narrow = useSyncExternalStore(
    subscribeLayout,
    () => window.matchMedia("(max-width: 1023px)").matches,
    () => false,
  );
  const dirty = draft.timeZone !== preferences.profile.timeZone;
  const blocker = useUnsavedProfile(dirty);

  function changeTimeZone(timeZone: WorkspaceTimeZone) {
    setDraft({ timeZone });
    setSaved(false);
  }
  function discard() {
    setDraft({ ...preferences.profile });
    setSaved(false);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveProfile(draft);
    setSaved(true);
  }

  return (
    <div className="page settings-page">
      <p
        className={`settings-persistence${persistence === "session" ? " settings-session" : ""}`}
        role="status"
      >
        {saved && !dirty ? "Profil disimpan. " : ""}
        {persistence === "device"
          ? "Pengaturan tersimpan di perangkat ini."
          : "Pengaturan hanya tersimpan selama sesi ini."}
        {storageIssue && <span> {storageIssue}</span>}
      </p>
      <Tabs.Root
        className="settings-layout"
        value={tab}
        onValueChange={setTab}
        orientation={narrow ? "horizontal" : "vertical"}
        activationMode="manual"
      >
        <Tabs.List className="settings-navigation" aria-label="Bagian pengaturan">
          {sections.map(({ value, label, Icon }) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="settings-nav-item"
              aria-label={label}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
              {value === "profile" && dirty && (
                <span className="settings-dirty-dot" aria-hidden="true" />
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="settings-content">
          <Tabs.Content value="profile" className="settings-tab-content">
            <ProfileSettings
              // The guard renders Pengaturan only with a signed in Akun.
              account={account ?? { name: "", email: null, username: null }}
              draft={draft}
              changeTimeZone={changeTimeZone}
              dirty={dirty}
              submit={submit}
              discard={discard}
            />
          </Tabs.Content>
          <Tabs.Content value="notifications" className="settings-tab-content">
            <NotificationSettings values={preferences.notifications} change={setNotification} />
          </Tabs.Content>
          {tab !== "profile" && dirty && (
            <p className="settings-draft-note" role="status">
              Perubahan profil belum disimpan. Buka tab Profil untuk menyimpan atau membuangnya.
            </p>
          )}
        </div>
      </Tabs.Root>
      <Modal
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
        title="Perubahan profil belum disimpan"
        description="Tetap di pengaturan untuk menyimpan profil, atau tinggalkan halaman dan buang perubahan yang belum disimpan."
      >
        <div className="modal-actions">
          <button
            className="btn"
            onClick={() => {
              if (blocker.state === "blocked") blocker.reset();
            }}
          >
            Tetap di pengaturan
          </button>
          <button
            className="btn danger"
            onClick={() => {
              discard();
              if (blocker.state === "blocked") blocker.proceed();
            }}
          >
            Buang dan tinggalkan
          </button>
        </div>
      </Modal>
    </div>
  );
}
