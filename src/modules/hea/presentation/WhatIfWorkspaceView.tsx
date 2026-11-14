import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Link } from "react-router";
import { Hint } from "../../../shared/ui/hint";
import { SkipToContent } from "../../../shared/ui/skip-to-content";
import { CompositionCard, GapCard, RankingCard, SummaryCard } from "./WhatIfCards";
import { WhatIfFormPanel } from "./WhatIfFormPanel";
import { WhatIfWhiteboard } from "./WhatIfWhiteboard";
import type { WhatIfWorkspaceModel } from "./useWhatIfWorkspace";
import "../../../shared/styles/focus.css";
import "./what-if.css";
import "./what-if-workspace.css";

export function WhatIfWorkspaceView({
  procurement,
  status,
  workspace,
  entries,
  vendor,
  setVendorId,
  onBack,
  onProcurement,
}: WhatIfWorkspaceModel & {
  onBack: () => void;
  onProcurement: (procurementId: string) => void;
}) {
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
        <div className="what-if-actions" />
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
            onProcurement={onProcurement}
            onVendor={setVendorId}
          />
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
    </div>
  );
}
