import { A5IntakeTabs, phaseLabels } from "./A5IntakeTabs";
import { Badge } from "../../../../shared/ui/badge";
import { A5IntakeDialogs } from "./A5IntakeDialogs";
import { Link } from "react-router";
import { EmptyState } from "../../../../shared/ui/empty-state";
import { A5ReviewLayout } from "../common/A5ReviewLayout";
import { A5IntakeEditor } from "./A5IntakeEditor";
import type { A5IntakeReviewModel } from "./useA5IntakeReview";
export function A5IntakeReviewView({
  batchId,
  commands,
  saveConfirms,
  batch,
  setActive,
  hashOpen,
  setHashOpen,
  conflictOpen,
  setConflictOpen,
  rejectedOpen,
  setRejectedOpen,
  confirm,
  setConfirm,
  leave,
  setLeave,
  error,
  setError,
  pending,
  hashConflicts,
  conflicts,
  publishing,
  blocker,
  active,
  tabs,
  exit,
  back,
  requestConfirm,
  confirmActive,
}: A5IntakeReviewModel) {
  const conflictActive = [...conflicts, ...hashConflicts].some((conflict) =>
    conflict.items.some((item) => item.id === active?.id),
  );
  if (!batch)
    return (
      <main className="page">
        <EmptyState title="Unggahan sesi tidak ditemukan" headingLevel={1}>
          Data sementara hilang setelah refresh.{" "}
          <Link to="/pengadaan">Kembali ke daftar pengadaan untuk mengunggah ulang.</Link>
        </EmptyState>
      </main>
    );
  return (
    <div className="focus-shell fernly-review a5-review a5-intake-review">
      <A5ReviewLayout
        name={active?.source.name ?? "Unggah Form A5"}
        busy={publishing}
        onBack={back}
        status={
          active && (
            <Badge tone={active.phase === "confirmed" ? "success" : "warning"}>
              {conflictActive
                ? "Konflik"
                : saveConfirms && active.phase === "confirmed"
                  ? "Tersimpan"
                  : phaseLabels[active.phase]}
            </Badge>
          )
        }
        actions={
          <button className="btn small" disabled={publishing} onClick={back}>
            Selesai
          </button>
        }
        tabs={
          <A5IntakeTabs
            batch={batch}
            active={active}
            tabs={tabs}
            conflicts={conflicts}
            hashConflicts={hashConflicts}
            setActive={setActive}
            setError={setError}
            saveConfirms={saveConfirms}
          />
        }
        source={
          active ? (
            <section
              id={`panel-${active.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${active.id}`}
              className="review-source"
            >
              <embed
                key={active.id}
                className="review-pdf-preview"
                src={active.source.path}
                type="application/pdf"
                title={`Preview PDF ${active.source.name}`}
              />
            </section>
          ) : (
            <div className="a5-no-files">
              <h2>Tidak ada PDF yang dapat diproses</h2>
              <p>Periksa jenis berkas dan batas ukuran, lalu unggah kembali.</p>
              <button className="btn" onClick={exit}>
                Kembali ke pengadaan
              </button>
            </div>
          )
        }
        editor={
          active ? (
            <A5IntakeEditor
              key={active.id}
              item={active}
              onEdit={(patch) => commands.edit(batchId, active.id, patch)}
              onRetry={() => commands.retry(batchId, active.id)}
              onSkip={() => commands.skip(batchId, active.id)}
              saveConfirms={saveConfirms}
              pending={pending}
              conflict={[...conflicts, ...hashConflicts].some((c) =>
                c.items.some((i) => i.id === active.id),
              )}
              onConflict={() => {
                if (hashConflicts.some((c) => c.items.some((i) => i.id === active.id)))
                  setHashOpen(true);
                else setConflictOpen(true);
              }}
              onConfirm={requestConfirm}
              error={error}
            />
          ) : (
            <div className="panel review-editor">
              <h2>Berkas tidak diproses</h2>
              {batch.rejected.map((r, i) => (
                <p key={i}>
                  {r.name}: {r.reason}
                </p>
              ))}
            </div>
          )
        }
      />
      <A5IntakeDialogs
        batch={batch}
        active={active}
        commands={commands}
        batchId={batchId}
        hashOpen={hashOpen}
        rejectedOpen={rejectedOpen}
        hashConflicts={hashConflicts}
        setHashOpen={setHashOpen}
        conflictOpen={conflictOpen}
        pending={pending}
        conflicts={conflicts}
        setConflictOpen={setConflictOpen}
        setRejectedOpen={setRejectedOpen}
        confirm={confirm}
        publishing={publishing}
        setConfirm={setConfirm}
        confirmActive={confirmActive}
        leave={leave}
        blocker={blocker}
        setLeave={setLeave}
        exit={exit}
      />
    </div>
  );
}
