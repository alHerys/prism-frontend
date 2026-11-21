import { useEffect, useRef } from "react";
import { useToast } from "../../shared/ui/toast-provider";
import type { LoadProblems } from "../bootstrap/load-problems";

/**
 * Shows a load problem from the server as an error toast, which stays until it is closed: a success
 * toast that follows does not replace it.
 */
export function LoadProblemToast({ problems }: { problems?: LoadProblems }) {
  const toast = useToast();
  const latest = useRef(toast);
  useEffect(() => {
    latest.current = toast;
  });
  useEffect(
    () => problems?.onProblem((message) => latest.current(message, true, undefined, true)),
    [problems],
  );
  return null;
}
