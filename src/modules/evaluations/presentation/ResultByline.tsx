import { useWorkspaceTime } from "../../../shared/ui/workspace-time";
import type { Snapshot } from "../domain/models";

/** Who calculated a Hasil Evaluasi and when, under its title. */
export function ResultByline({ snapshot }: { snapshot: Pick<Snapshot, "actor" | "createdAt"> }) {
  const dateTime = useWorkspaceTime();
  return (
    <p className="evaluation-result-byline">
      {snapshot.actor && <>Dihitung oleh {snapshot.actor.name} · </>}
      <time dateTime={snapshot.createdAt}>{dateTime(snapshot.createdAt)}</time>
    </p>
  );
}
