/** Frozen, replace-only state that lives for the session, with change listeners. */
export function createSessionStore<T extends object>(initial: T) {
  let snapshot: T = Object.freeze(initial);
  const listeners = new Set<() => void>();
  const freeze = (value: unknown): void => {
    if (value && typeof value === "object") {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    replace: (data: T) => {
      snapshot = structuredClone(data);
      freeze(snapshot);
      listeners.forEach((listener) => listener());
    },
  };
}
