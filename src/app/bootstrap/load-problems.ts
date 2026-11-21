/**
 * Tells the page when the team's data could not be read from the server. A problem reported before
 * the page listens waits for the first listener, since the first read starts with the session check.
 */
export function createLoadProblems() {
  const listeners = new Set<(message: string) => void>();
  let waiting: string | undefined;
  return {
    report(message: string) {
      if (listeners.size) listeners.forEach((listener) => listener(message));
      else waiting = message;
    },
    onProblem(listener: (message: string) => void) {
      listeners.add(listener);
      if (waiting !== undefined) {
        const message = waiting;
        waiting = undefined;
        listener(message);
      }
      return () => void listeners.delete(listener);
    },
  };
}

export type LoadProblems = ReturnType<typeof createLoadProblems>;
