import type { SavedScenarioGateway } from "../application/ports";
import type { SavedScenario } from "../application/what-if";
import type { ReadStore } from "../../../shared/kernel/read-store";
import type { Actor } from "../../../shared/kernel/actor";

function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Skenario Tersimpan in session memory until the backend stores them (DEC-022): every user of the
 * session sees them, and a reload clears them. Newest first; each record is a frozen copy.
 */
export function createSessionScenarios({
  now = () => new Date(),
  actor = () => null,
}: {
  now?: () => Date;
  /** The Akun saving now, copied onto the record. */
  actor?: () => Actor | null;
} = {}): SavedScenarioGateway & ReadStore<readonly SavedScenario[]> {
  let scenarios: readonly SavedScenario[] = Object.freeze([]);
  let serial = 0;
  const listeners = new Set<() => void>();
  const publish = (next: readonly SavedScenario[]) => {
    scenarios = Object.freeze(next);
    listeners.forEach((listener) => listener());
  };
  return {
    getSnapshot: () => scenarios,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async save(draft) {
      serial += 1;
      const scenario = freeze({
        ...structuredClone(draft),
        id: `skenario-${serial}`,
        savedAt: now().toISOString(),
        actor: actor(),
      });
      publish([scenario, ...scenarios]);
      return scenario;
    },
    async remove(id) {
      publish(scenarios.filter((scenario) => scenario.id !== id));
    },
  };
}

/** HEA data from the session with the Skenario Tersimpan joined in, one snapshot per change. */
export function withSavedScenarios<T extends object>(
  source: ReadStore<T>,
  scenarios: ReadStore<readonly SavedScenario[]>,
): ReadStore<T & { readonly scenarios: readonly SavedScenario[] }> {
  let parent: T | undefined;
  let saved: readonly SavedScenario[] | undefined;
  let value: T & { readonly scenarios: readonly SavedScenario[] };
  return {
    subscribe(listener) {
      const stopSource = source.subscribe(listener);
      const stopScenarios = scenarios.subscribe(listener);
      return () => {
        stopSource();
        stopScenarios();
      };
    },
    getSnapshot() {
      const next = source.getSnapshot();
      const list = scenarios.getSnapshot();
      if (next !== parent || list !== saved) {
        parent = next;
        saved = list;
        value = Object.freeze({ ...next, scenarios: list });
      }
      return value;
    },
  };
}
