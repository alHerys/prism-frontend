import type { LocalState } from "./state";
import type { ReadStore } from "../../../shared/kernel/read-store";
export interface LocalStateSource {
  getState(): LocalState;
  subscribe(listener: () => void): () => void;
}
export function projection<T>(
  source: LocalStateSource,
  select: (state: LocalState) => T,
): ReadStore<T> {
  let parent: LocalState | undefined;
  let snapshot: T;
  let fingerprint: string;
  return {
    subscribe: source.subscribe,
    getSnapshot: () => {
      const state = source.getState();
      if (state !== parent) {
        const next = select(state);
        const encoded = JSON.stringify(next);
        if (encoded !== fingerprint) {
          snapshot = Object.freeze(next);
          fingerprint = encoded;
        }
        parent = state;
      }
      return snapshot;
    },
  };
}
