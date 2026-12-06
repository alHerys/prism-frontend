import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { useState } from "react";
import { Link } from "react-router";
import { Hint } from "../../../shared/ui/hint";
import { Modal } from "../../../shared/ui/modal";
import { SkipToContent } from "../../../shared/ui/skip-to-content";
import { useToast } from "../../../shared/ui/toast-provider";
import type { ScenarioListing } from "../application/what-if";
import { CompositionCard, GapCard, RankingCard, SummaryCard } from "./WhatIfCards";
import { WhatIfExportDialog } from "./WhatIfExportDialog";
import { WhatIfFormPanel } from "./WhatIfFormPanel";
import { WhatIfSaveDialog } from "./WhatIfSaveDialog";
import { OLD_SCENARIO } from "../application/what-if-format";
import { WhatIfScenarioTabs, tabId } from "./WhatIfScenarioTabs";
import { WhatIfSnackbar } from "./WhatIfSnackbar";
import { WhatIfTargetBox } from "./WhatIfTargetBox";
import { WhatIfWhiteboard } from "./WhatIfWhiteboard";
import type { WhatIfWorkspaceModel } from "./useWhatIfWorkspace";
import "../../../shared/styles/focus.css";
import "./what-if.css";
import "./what-if-workspace.css";
import "./what-if-scenarios.css";

export function WhatIfWorkspaceView({
  procurement,
  status,
  workspace,
  entries,
  scenarios,
  scenario,
  vendor,
  activeCell,
  activeTkdn,
  blocker,
  dirty,
  canSave,
  setInvalid,
  selectVendor,
  showTab,
  selectCell,
  selectTkdn,
  closeTkdn,
  tkdnMoved,
  editCell,
  editPercent,
  editTkdn,
  tkdnAdjust,
  tkdnOptions,
  chooseTkdnAdjust,
  resetCell,
  resetTkdn,
  resetVendor,
  resetAll,
  save,
  continueScenario,
  remove,
  targetRank,
  selectTargetRank,
  target,
  applied,
  applyTarget,
  undoTarget,
  onBack,
  onProcurement,
}: WhatIfWorkspaceModel & {
  onBack: () => void;
  onProcurement: (procurementId: string) => void;
}) {
  const toast = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState<ScenarioListing>();
  const before = vendor && workspace?.titikAwal.results.find((row) => row.vendorId === vendor.id);
  const after = vendor && workspace?.results.find((row) => row.vendorId === vendor.id);
  return (
    <div className="what-if">
      <SkipToContent />
      <header className="what-if-topbar">
        <Hint label="Kembali">
          <button type="button" className="what-if-back" aria-label="Kembali" onClick={onBack}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
        </Hint>
        <div className="what-if-title">
          <h1>What-if</h1>
          {procurement && (
            <span>
              {procurement.name} · {procurement.number}
            </span>
          )}
        </div>
        <div className="what-if-actions">
          {workspace &&
            (scenario ? (
              <>
                {scenario.scenario.actor && (
                  <span className="what-if-saved-by">
                    Disimpan oleh {scenario.scenario.actor.name}
                  </span>
                )}
                {scenario.old ? (
                  <span className="what-if-old-status">{OLD_SCENARIO}</span>
                ) : (
                  <button
                    type="button"
                    className="what-if-primary"
                    onClick={() => (dirty ? setReplacing(true) : continueScenario())}
                  >
                    Lanjutkan dari sini
                  </button>
                )}
                <button
                  type="button"
                  className="what-if-secondary"
                  onClick={() => setExporting(true)}
                >
                  Ekspor PDF
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="what-if-reset-all"
                  disabled={!workspace.edits.length}
                  onClick={() => setConfirmReset(true)}
                >
                  Reset Semua
                </button>
                <button
                  type="button"
                  className="what-if-primary"
                  disabled={!canSave}
                  onClick={() => setSaving(true)}
                >
                  Simpan skenario
                </button>
                <button
                  type="button"
                  className="what-if-secondary"
                  disabled={!canSave}
                  onClick={() => setExporting(true)}
                >
                  Ekspor PDF
                </button>
              </>
            ))}
        </div>
      </header>
      {!workspace || !vendor || !before || !after ? (
        <main className="what-if-unavailable" id="main-content" tabIndex={-1}>
          <strong>
            {!procurement
              ? "Pengadaan tidak ditemukan"
              : status === "partial"
                ? "Belum semua Vendor dievaluasi"
                : "Belum ada Hasil Evaluasi HEA"}
          </strong>
          {procurement ? (
            <Link className="what-if-link" to={`/pengadaan/${procurement.id}`}>
              Buka Pengadaan
            </Link>
          ) : (
            <Link className="what-if-link" to="/what-if">
              Buka daftar What-if
            </Link>
          )}
        </main>
      ) : (
        <main className="what-if-body" id="main-content" tabIndex={-1}>
          <WhatIfFormPanel
            workspace={workspace}
            vendor={vendor}
            entries={entries}
            readOnly={!!scenario}
            activeCell={activeCell}
            activeTkdn={activeTkdn}
            onProcurement={onProcurement}
            onVendor={selectVendor}
            onSelectCell={selectCell}
            onSelectTkdn={selectTkdn}
            onCloseTkdn={closeTkdn}
            tkdnMoved={tkdnMoved}
            onEdit={editCell}
            onPercent={editPercent}
            onEditTkdn={editTkdn}
            tkdnAdjust={tkdnAdjust}
            tkdnOptions={tkdnOptions}
            onChooseTkdnAdjust={chooseTkdnAdjust}
            onResetCell={resetCell}
            onResetTkdn={resetTkdn}
            onResetVendor={resetVendor}
            onInvalid={setInvalid}
          >
            {target && (
              <WhatIfTargetBox
                vendors={workspace.vendors.length}
                rank={targetRank}
                target={target}
                readOnly={!!scenario}
                canUndo={!scenario && applied?.vendorId === vendor.id}
                onRank={selectTargetRank}
                onApply={applyTarget}
                onUndo={undoTarget}
              />
            )}
          </WhatIfFormPanel>
          <section className="what-if-results" aria-label="Hasil simulasi">
            <WhatIfScenarioTabs
              scenarios={scenarios}
              active={scenario?.scenario.id}
              onSelect={showTab}
              onRemove={setRemoving}
            />
            <div
              className="what-if-board"
              id="what-if-board"
              role="tabpanel"
              aria-labelledby={tabId(scenario?.scenario.id)}
            >
              <WhatIfWhiteboard>
                <SummaryCard vendorName={vendor.name} before={before} after={after} />
                <CompositionCard form={vendor.form} />
                <RankingCard
                  before={workspace.titikAwal.results}
                  after={workspace.results}
                  selectedId={vendor.id}
                />
                <GapCard after={workspace.results} selectedId={vendor.id} />
              </WhatIfWhiteboard>
            </div>
          </section>
        </main>
      )}
      {applied && (
        <WhatIfSnackbar
          key={applied.serial}
          hidden={!!scenario}
          rank={applied.rank}
          onUndo={undoTarget}
          onLeave={() =>
            // Keyboard focus moves to the Harga Target box: its action, or else its rank.
            requestAnimationFrame(() => {
              const box = document.querySelector(".what-if-target");
              (
                box?.querySelector<HTMLElement>("[data-target-action]") ??
                box?.querySelector<HTMLElement>('[aria-label="Peringkat tujuan"]')
              )?.focus();
            })
          }
        />
      )}
      <Modal
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset semua perubahan?"
        description="Semua Vendor kembali ke Titik Awal."
        fallbackFocus="#main-content"
      >
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              resetAll();
              setConfirmReset(false);
            }}
          >
            Reset Semua
          </button>
        </div>
      </Modal>
      {exporting && workspace && procurement && (
        <WhatIfExportDialog
          workspace={workspace}
          procurement={procurement}
          scenario={scenario}
          target={vendor && target && { vendorId: vendor.id, rank: targetRank, value: target }}
          onClose={() => setExporting(false)}
        />
      )}
      <WhatIfSaveDialog
        open={saving}
        onOpenChange={setSaving}
        onSave={async (input) => {
          await save(input);
          toast("Skenario tersimpan");
        }}
      />
      <Modal
        open={replacing}
        onOpenChange={setReplacing}
        title="Ganti simulasi saat ini?"
        description="Perubahan belum disimpan."
        fallbackFocus="#main-content"
      >
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setReplacing(false)}>
            Batal
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              continueScenario();
              setReplacing(false);
            }}
          >
            Ganti
          </button>
        </div>
      </Modal>
      <Modal
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title="Hapus Skenario Tersimpan?"
        description={removing?.scenario.name}
        fallbackFocus="#main-content"
      >
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setRemoving(undefined)}>
            Batal
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={async () => {
              const listing = removing;
              setRemoving(undefined);
              if (!listing) return;
              try {
                await remove(listing.scenario.id);
              } catch {
                toast("Skenario Tersimpan tidak terhapus. Coba lagi.", true);
              }
            }}
          >
            Hapus
          </button>
        </div>
      </Modal>
      <Modal
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
        title="Tinggalkan simulasi?"
        description="Perubahan belum disimpan."
      >
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            onClick={() => blocker.state === "blocked" && blocker.reset()}
          >
            Tetap di sini
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => blocker.state === "blocked" && blocker.proceed()}
          >
            Tinggalkan
          </button>
        </div>
      </Modal>
    </div>
  );
}
