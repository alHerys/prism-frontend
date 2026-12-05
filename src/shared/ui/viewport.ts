import { useSyncExternalStore } from "react";

const narrowQuery = "(max-width: 1023px)";

function subscribeViewport(listener: () => void) {
  const media = window.matchMedia?.(narrowQuery);
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}

const narrowViewport = () => window.matchMedia?.(narrowQuery).matches ?? false;

/** Below 1024 px, where side columns give way to a drawer. */
export const useNarrowViewport = () =>
  useSyncExternalStore(subscribeViewport, narrowViewport, () => false);
