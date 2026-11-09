import type { A5IntakeReviewModel } from "./useA5IntakeReview";
import type { IntakeBatch } from "../../domain/intake";
export const phaseLabels = {
  queued: "Menunggu",
  reading: "Membaca",
  ready: "Perlu diperiksa",
  failed: "Gagal",
  skipped: "Dilewati",
  confirmed: "Terkonfirmasi",
};
type Props = Pick<
  A5IntakeReviewModel,
  "active" | "tabs" | "conflicts" | "hashConflicts" | "setActive" | "setError" | "saveConfirms"
> & { batch: IntakeBatch };
export function A5IntakeTabs({
  batch,
  active,
  tabs,
  conflicts,
  hashConflicts,
  setActive,
  setError,
  saveConfirms,
}: Props) {
  return (
    <>
      <div className="a5-batch-tabs" role="tablist" aria-label="Form A5 unggahan" ref={tabs}>
        {batch.items.map((item, index) => {
          const conflict = [...conflicts, ...hashConflicts].some((c) =>
            c.items.some((i) => i.id === item.id),
          );
          return (
            <button
              key={item.id}
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={active?.id === item.id}
              aria-controls={`panel-${item.id}`}
              tabIndex={active?.id === item.id ? 0 : -1}
              title={item.source.name}
              onClick={() => {
                setActive(item.id);
                setError("");
              }}
              onKeyDown={(e) => {
                const nextIndex =
                  e.key === "ArrowRight"
                    ? (index + 1) % batch.items.length
                    : e.key === "ArrowLeft"
                      ? (index - 1 + batch.items.length) % batch.items.length
                      : e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? batch.items.length - 1
                          : -1;
                if (nextIndex < 0) return;
                e.preventDefault();
                setActive(batch.items[nextIndex].id);
                setError("");
                tabs.current
                  ?.querySelector<HTMLButtonElement>(`#tab-${batch.items[nextIndex].id}`)
                  ?.focus();
              }}
            >
              <strong>{item.vendorName || item.source.name}</strong>
              <span className={`a5-tab-status ${conflict ? "conflict" : item.phase}`}>
                {conflict
                  ? "Konflik"
                  : saveConfirms && item.phase === "confirmed"
                    ? "Tersimpan"
                    : phaseLabels[item.phase]}
              </span>
            </button>
          );
        })}
      </div>
      {batch.items
        .filter((i) => i.id !== active?.id)
        .map((i) => (
          <div
            key={i.id}
            id={`panel-${i.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${i.id}`}
            hidden
          />
        ))}
    </>
  );
}
