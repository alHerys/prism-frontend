import { describe, expect, it } from "vitest";
import { defaultWorkspacePreferences } from "../../shared/kernel/workspace-preferences";
import { createBrowserPreferencesStorage } from "./workspace-preferences";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() {
    return this.values.size;
  }
  clear() {
    this.values.clear();
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

const key = "prism.ui-preferences.v1";

describe("browser workspace preference storage", () => {
  it("accesses browser storage lazily and round-trips only UI preferences", () => {
    const memory = new MemoryStorage();
    let accesses = 0;
    const storage = createBrowserPreferencesStorage(() => {
      accesses++;
      return memory;
    });
    expect(accesses).toBe(0);
    expect(storage.load()).toBeNull();
    const preferences = defaultWorkspacePreferences();
    preferences.profile = { timeZone: "Europe/London" };
    preferences.notifications.export = false;
    storage.save(preferences);
    expect(memory.length).toBe(1);
    expect(memory.key(0)).toBe(key);
    expect(storage.load()).toEqual(preferences);
    expect(memory.getItem(key)).not.toMatch(/documents|procurements|snapshots|token|password/);
    expect(accesses).toBe(3);
  });

  it("reads older device data with a local name, role and bio and keeps only the time zone", () => {
    const memory = new MemoryStorage();
    const notifications = { procurement: false, evaluation: true, export: true, publication: true };
    const raw = JSON.stringify({
      version: 1,
      preferences: {
        profile: {
          name: "Dewi Anggraini",
          email: "dewi@contoh.test",
          role: "Evaluator",
          bio: "Profil lama",
          timeZone: "Africa/Lagos",
        },
        notifications,
      },
    });
    memory.setItem(key, raw);
    const storage = createBrowserPreferencesStorage(() => memory);

    const loaded = storage.load();

    expect(loaded).toEqual({ profile: { timeZone: "Africa/Lagos" }, notifications });
    expect(memory.getItem(key)).toBe(raw);
    storage.save(loaded!);
    expect(memory.getItem(key)).not.toMatch(/Dewi|dewi@|Evaluator|Profil lama/);
  });

  it.each(["forest", "ocean", "plum", "ember", "unsupported", 7])(
    "reads older device data still holding the colour value %s with time zone and notifications intact",
    (accent) => {
      const memory = new MemoryStorage();
      const profile = { timeZone: "Europe/London" };
      const notifications = {
        procurement: false,
        evaluation: true,
        export: false,
        publication: true,
      };
      const raw = JSON.stringify({ version: 1, preferences: { profile, accent, notifications } });
      memory.setItem(key, raw);
      const storage = createBrowserPreferencesStorage(() => memory);

      const loaded = storage.load();

      expect(loaded).toEqual({ profile, notifications });
      // Reading alone leaves the stored data as it was.
      expect(memory.getItem(key)).toBe(raw);

      storage.save(loaded!);
      expect(JSON.parse(memory.getItem(key)!)).toEqual({
        version: 1,
        preferences: { profile, notifications },
      });
    },
  );

  it.each([
    "not json",
    "null",
    JSON.stringify({
      profile: { name: "Missing required fields" },
      notifications: {},
    }),
    JSON.stringify({
      version: 1,
      preferences: {
        ...defaultWorkspacePreferences(),
        profile: { ...defaultWorkspacePreferences().profile, timeZone: "Invalid/Zone" },
      },
    }),
    JSON.stringify({
      version: 1,
      preferences: {
        ...defaultWorkspacePreferences(),
        notifications: { ...defaultWorkspacePreferences().notifications, publication: "yes" },
      },
    }),
  ])("does not accept corrupted or unsupported preference data (%s)", (raw) => {
    const memory = new MemoryStorage();
    memory.setItem(key, raw);
    const storage = createBrowserPreferencesStorage(() => memory);
    expect(() => storage.load()).toThrow();
    // Corruption is reported rather than silently rewriting a user's browser data.
    expect(memory.getItem(key)).toBe(raw);
  });

  it("reports denied access and write failures to the provider", () => {
    const denied = createBrowserPreferencesStorage(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    expect(() => denied.load()).toThrow("Blocked");
    expect(() => denied.save(defaultWorkspacePreferences())).toThrow("Blocked");
    const memory = new MemoryStorage();
    memory.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
    const full = createBrowserPreferencesStorage(() => memory);
    expect(() => full.save(defaultWorkspacePreferences())).toThrow("Full");
    expect(memory.length).toBe(0);
  });
});
