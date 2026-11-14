import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { useState } from "react";
import { Link } from "react-router";
import { Hint } from "../../../shared/ui/hint";
import { Modal } from "../../../shared/ui/modal";
import { SkipToContent } from "../../../shared/ui/skip-to-content";
import { CompositionCard, GapCard, RankingCard, SummaryCard } from "./WhatIfCards";
import { WhatIfFormPanel } from "./WhatIfFormPanel";
import { WhatIfSnackbar } from "./WhatIfSnackbar";
import { WhatIfTargetBox } from "./WhatIfTargetBox";
import type { WhatIfWorkspaceModel } from "./useWhatIfWorkspace";
import "../../../shared/styles/focus.css";
import "./what-if.css";
import "./what-if-workspace.css";

function DotGrid() {
  return (
    <svg className="what-if-dots" aria-hidden="true">
      <defs>
        <pattern id="what-if-dot" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#what-if-dot)" />
    </svg>
  );
}

export function WhatIfWorkspaceView({
  procurement,
  status,
  workspace,
  entries,
  vendor,
  activeCell,
  blocker,
  selectVendor,
  selectCell,
  editCell,
  resetCell,
  resetVendor,
  resetAll,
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
  const [confirmReset, setConfirmReset] = useState(false);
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
          {workspace && (
            <button
              type="button"
              className="what-if-reset-all"
              disabled={!workspace.edits.length}
              onClick={() => setConfirmReset(true)}
            >
              Reset Semua
            </button>
          )}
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
            activeCell={activeCell}
            onProcurement={onProcurement}
            onVendor={selectVendor}
            onSelectCell={selectCell}
            onEdit={editCell}
            onResetCell={resetCell}
            onResetVendor={resetVendor}
          >
            {target && (
              <WhatIfTargetBox
                vendors={workspace.vendors.length}
                rank={targetRank}
                target={target}
                canUndo={applied?.vendorId === vendor.id}
                onRank={selectTargetRank}
                onApply={applyTarget}
                onUndo={undoTarget}
              />
            )}
          </WhatIfFormPanel>
          <section className="what-if-results" aria-label="Hasil simulasi">
            <div className="what-if-tabs" role="tablist" aria-label="Simulasi">
              <button
                type="button"
                role="tab"
                id="what-if-tab-simulation"
                aria-selected="true"
                aria-controls="what-if-board"
                className="what-if-tab"
              >
                Simulasi
              </button>
            </div>
            <div
              className="what-if-board"
              id="what-if-board"
              role="tabpanel"
              aria-labelledby="what-if-tab-simulation"
            >
              <DotGrid />
              <div className="what-if-board-scroll">
                <div className="what-if-cards">
                  <SummaryCard vendorName={vendor.name} before={before} after={after} />
                  <CompositionCard form={vendor.form} />
                  <RankingCard
                    before={workspace.titikAwal.results}
                    after={workspace.results}
                    selectedId={vendor.id}
                  />
                  <GapCard after={workspace.results} selectedId={vendor.id} />
                </div>
              </div>
            </div>
          </section>
        </main>
      )}
      {applied && (
        <WhatIfSnackbar
          key={applied.serial}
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
