import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Button } from "../../../../shared/ui/button";
import { EmptyState } from "../../../../shared/ui/empty-state";
import { GoogleDriveMark } from "../../../../shared/ui/google-drive-mark";
import { SkipToContent } from "../../../../shared/ui/skip-to-content";
import {
  driveBatchProgress,
  driveBatchTabs,
  driveItemStatus,
  firstToReview,
} from "../../domain/drive-batch";
import type { DriveBatchItem, DriveItemStatus } from "../../domain/drive-batch";
import { A5ConflictDialog } from "../a5-intake/A5ConflictDialog";
import { UnconfirmedUploadDialog } from "../common/UnconfirmedUploadDialog";
import { DriveA5Panel } from "./DriveA5Panel";
import { DriveSheetPanel } from "./DriveSheetPanel";
import { UnreadableLeftDialog } from "./UnreadableLeftDialog";
import type { DriveBatchReviewModel } from "./useDriveBatchReview";

const statusLabels: Record<DriveItemStatus, string> = {
  periksa: "Perlu diperiksa",
  terkonfirmasi: "Terkonfirmasi",
  gagal: "Gagal dibaca",
  dilewati: "Dilewati",
};
const kindLabels: Record<DriveBatchItem["kind"], string> = {
  OE: "OE",
  FORM_A5: "Form A5",
  OFFER: "Rincian Penawaran",
};

function StatusIcon({ status }: { status: DriveItemStatus }) {
  if (status === "terkonfirmasi")
    return <CheckCircle size={18} weight="fill" data-status={status} aria-hidden="true" />;
  if (status === "gagal")
    return <WarningCircle size={18} weight="fill" data-status={status} aria-hidden="true" />;
  // Work waiting on the Evaluator stands out from the documents already done.
  if (status === "periksa")
    return <Warning size={18} weight="fill" data-status={status} aria-hidden="true" />;
  return <span className="drive-status-dot" data-status={status} aria-hidden="true" />;
}

export function DriveBatchReviewView({
  procurementId,
  batchId,
  batch,
  active,
  commands,
  conflicts,
  conflictOpen,
  setConflictOpen,
  error,
  busy,
  open,
  save,
  finish,
  confirmSheet,
  leaving,
  setLeaving,
  leaveAs,
  unreadable,
  skipUnreadable,
}: DriveBatchReviewModel) {
  const tablist = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tablist.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active?.id]);
  if (!batch || !active)
    return (
      <main className="page">
        <EmptyState title="Berkas Google Drive tidak ditemukan" headingLevel={1}>
          <Link to={`/pengadaan/${encodeURIComponent(procurementId)}`}>Kembali ke pengadaan</Link>
        </EmptyState>
      </main>
    );
  const tabs = driveBatchTabs(batch);
  const current = Math.max(
    0,
    tabs.findIndex((tab) => tab.items.some((item) => item.id === active.id)),
  );
  const progress = driveBatchProgress(batch);
  const done = progress.done === progress.total;
  // A tab opens on its first document that still has work.
  const openTab = (index: number) => open(firstToReview(batch, tabs[index].items).id);
  return (
    <div className="drive-review">
      <SkipToContent />
      <header className="drive-review-head">
        <button
          type="button"
          className="icon-button drive-review-back"
          aria-label="Kembali ke pengadaan"
          title="Kembali ke pengadaan"
          disabled={busy}
          onClick={finish}
        >
          <ArrowLeft size={24} aria-hidden="true" />
        </button>
        <GoogleDriveMark size={24} />
        <h1 title={batch.folder.name}>{batch.folder.name}</h1>
        <span className="drive-review-progress">
          {progress.done} dari {progress.total} selesai
        </span>
        <Button variant={done ? "primary" : "secondary"} disabled={busy} onClick={finish}>
          Selesai
        </Button>
      </header>
      <div className="drive-review-tabs" role="tablist" aria-label="OE dan Vendor" ref={tablist}>
        {tabs.map((tab, index) => {
          const tabProgress = driveBatchProgress(batch, tab.items);
          const selected = index === current;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`drive-tab-${index}`}
              aria-selected={selected}
              aria-controls="drive-review-panel"
              tabIndex={selected ? 0 : -1}
              disabled={busy && !selected}
              title={tab.label}
              onClick={() => !selected && openTab(index)}
              onKeyDown={(event) => {
                const last = tabs.length - 1;
                const target =
                  event.key === "ArrowRight"
                    ? index === last
                      ? 0
                      : index + 1
                    : event.key === "ArrowLeft"
                      ? index === 0
                        ? last
                        : index - 1
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? last
                          : -1;
                if (target < 0) return;
                event.preventDefault();
                openTab(target);
                tablist.current?.querySelector<HTMLElement>(`#drive-tab-${target}`)?.focus();
              }}
            >
              <strong>{tab.label}</strong>
              <span data-done={tabProgress.done === tabProgress.total || undefined}>
                {tabProgress.done} dari {tabProgress.total} selesai
              </span>
            </button>
          );
        })}
      </div>
      <div
        id="drive-review-panel"
        role="tabpanel"
        aria-labelledby={`drive-tab-${current}`}
        className="drive-review-panel"
      >
        <div className="drive-review-documents" role="group" aria-label="Dokumen">
          {tabs[current].items.map((item) => {
            const status = driveItemStatus(batch, item);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === active.id}
                disabled={busy && item.id !== active.id}
                title={item.file.name}
                onClick={() => open(item.id)}
              >
                <StatusIcon status={status} />
                <span className="drive-review-document">
                  <strong>{kindLabels[item.kind]}</strong>
                  <span className="drive-review-file">{item.file.name}</span>
                  <span className="drive-review-status" data-status={status}>
                    {statusLabels[status]}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <main id="main-content" tabIndex={-1} className="drive-review-main">
          {active.kind === "FORM_A5" ? (
            <DriveA5Panel
              key={active.id}
              item={active}
              saveConfirms={commands.reviewWorkflow === "SAVE_CONFIRMS"}
              error={error}
              onEdit={(patch) => commands.edit(batchId, active.id, patch)}
              onRetry={() => void commands.retry(batchId, active.id)}
              onSave={() => void save()}
            />
          ) : (
            <DriveSheetPanel
              key={active.id}
              item={active}
              status={driveItemStatus(batch, active)}
              vendor={commands.offerVendor(batchId, active.id)}
              onOpen={() => void commands.open(batchId, active.id)}
              onChooseSheet={(sheetId) => commands.chooseSheet(batchId, active.id, sheetId)}
              onNameVendor={(name) => commands.nameVendor(batchId, active.id, name)}
              onConfirm={() => void confirmSheet()}
            />
          )}
        </main>
      </div>
      <UnreadableLeftDialog
        open={leaving.open && unreadable.length > 0}
        names={unreadable.map((item) => item.file.name)}
        onSkip={skipUnreadable}
        onDraft={() => leaveAs("draft")}
        onStay={() => setLeaving({ open: false, left: 0 })}
      />
      <UnconfirmedUploadDialog
        open={leaving.open && unreadable.length === 0 && !leaving.saved}
        subject={`${leaving.left} dokumen`}
        busy={leaving.busy}
        failure=""
        onDraft={() => leaveAs("draft")}
        onDiscard={() => leaveAs("discard")}
        onSaveAll={() => void leaveAs("save")}
        onStay={() => setLeaving({ open: false, left: 0 })}
      />
      <A5ConflictDialog
        open={conflictOpen}
        conflicts={conflicts.filter((c) => c.items.some((item) => item.id === active.id))}
        onClose={() => setConflictOpen(false)}
        onResolve={(key, selected) => commands.resolve(batchId, key, selected)}
      />
    </div>
  );
}
