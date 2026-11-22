import { useCallback, useEffect, useRef } from "react";
import { useBlocker, type BlockerFunction } from "react-router";

/**
 * One guard for leaving a review screen inside the app. Unsaved corrections stop any change of
 * page (and, with `search`, of the query). An upload not yet confirmed stops a change of page,
 * so the Evaluator chooses to keep it as a draft or discard it. Closing the tab asks only about
 * unsaved corrections; an unconfirmed upload then simply stays as a draft.
 */
export function useUnsavedReview(
  dirty: boolean,
  { unconfirmed = false, search = false }: { unconfirmed?: boolean; search?: boolean } = {},
) {
  // Read at navigation time: the router learns a new blocker function only in a later effect,
  // which can run after a save has already asked to leave.
  const state = useRef({ dirty, unconfirmed, released: false });
  state.current.dirty = dirty;
  state.current.unconfirmed = unconfirmed;
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) => {
        const { dirty, unconfirmed, released } = state.current;
        if (released) return false;
        const page = currentLocation.pathname !== nextLocation.pathname;
        const query = search && currentLocation.search !== nextLocation.search;
        return (dirty && (page || query)) || (unconfirmed && page);
      },
      [search],
    ),
  );
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  /** Lets the next navigation through: the document was confirmed, kept, or discarded. */
  const release = useCallback(() => {
    state.current.released = true;
  }, []);

  return { blocker, release };
}
