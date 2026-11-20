export type NotificationCategory = "procurement" | "evaluation" | "export" | "publication";
export type WorkspaceTimeZone =
  "Asia/Jakarta" | "Europe/London" | "Africa/Lagos" | "America/New_York";
/** What Profil keeps on this device. Name and email come from the Akun, not from here. */
export interface WorkspaceProfile {
  timeZone: WorkspaceTimeZone;
}
export interface WorkspacePreferences {
  profile: WorkspaceProfile;
  notifications: Record<NotificationCategory, boolean>;
}
export interface WorkspacePreferencesStorage {
  load(): WorkspacePreferences | null;
  save(preferences: WorkspacePreferences): void;
}
export function defaultWorkspacePreferences(): WorkspacePreferences {
  return {
    profile: { timeZone: "Asia/Jakarta" },
    notifications: { procurement: true, evaluation: true, export: true, publication: true },
  };
}
/** Older data may still hold a local name, email, role or bio; they are ignored, not refused. */
export function isWorkspacePreferences(value: unknown): value is WorkspacePreferences {
  if (!value || typeof value !== "object") return false;
  const { profile, notifications } = value as Partial<WorkspacePreferences>;
  return (
    !!profile &&
    typeof profile === "object" &&
    ["Asia/Jakarta", "Europe/London", "Africa/Lagos", "America/New_York"].includes(
      profile.timeZone,
    ) &&
    !!notifications &&
    typeof notifications === "object" &&
    ["procurement", "evaluation", "export", "publication"].every(
      (key) => typeof notifications[key as NotificationCategory] === "boolean",
    )
  );
}
