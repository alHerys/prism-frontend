import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { ResultPanel } from "../../modules/evaluations/presentation/ResultPanel";
import { useEffect, useRef } from "react";
import type { ComponentProps } from "react";
import { Link } from "react-router";
import "../../shared/styles/focus.css";
import { EmptyState as Empty } from "../../shared/ui/empty-state";
import { Modal } from "../../shared/ui/modal";
import { SkipToContent } from "../../shared/ui/skip-to-content";
import { HEAPanel } from "../../modules/hea/presentation/HEAPanel";
import { PDPanel } from "../../modules/price-deviation/presentation/PDPanel";
import type { ProcurementDetailModel } from "./view-models";
import { ProcurementWorkHeader } from "./ProcurementWorkHeader";
import { ProcurementWorkspace } from "./ProcurementWorkspace";
import "./procurement.css";

/** The Leaderboard HEA, with a way into What-if for this Pengadaan. */
function HEAResult(props: ComponentProps<typeof ResultPanel>) {
  return (
    <ResultPanel
      {...props}
      actions={
        <Link className="btn" to={`/what-if/${props.procurement.id}?dari=pengadaan`}>
          <SlidersHorizontal aria-hidden="true" />
          What-if
        </Link>
      }
    />
  );
}

export function ProcurementDetailView({
  setParams,
  evaluation,
  arrivedAtEvaluation,
  p,
  vendorOpen,
  setVendorOpen,
  vendorName,
  setVendorName,
  docs,
  vendors,
  addVendor,
  dateTime,
}: ProcurementDetailModel) {
  const evaluationSection = useRef<HTMLElement>(null);
  const arrived = useRef(arrivedAtEvaluation);
  useEffect(() => {
    if (!arrived.current) return;
    // Runs after the shell has reset the scroll position for the new route.
    const frame = requestAnimationFrame(() => evaluationSection.current?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!p)
    return (
      <div className="work-screen">
        <SkipToContent />
        <ProcurementWorkHeader />
        <main className="page procurement-detail-page" id="main-content" tabIndex={-1}>
          <Empty title="Pengadaan tidak ditemukan" headingLevel={1}>
            Kembali ke <Link to="/pengadaan">daftar pengadaan</Link>.
          </Empty>
        </main>
      </div>
    );
  return (
    <div className="work-screen">
      <SkipToContent />
      <ProcurementWorkHeader procurement={p} vendorCount={vendors.length} dateTime={dateTime} />
      <main className="page procurement-detail-page" id="main-content" tabIndex={-1}>
        <div className="procurement-stage-content">
          <ProcurementWorkspace
            procurement={p}
            documents={docs}
            vendors={vendors}
            onAddVendor={() => setVendorOpen(true)}
          />
          <section
            ref={evaluationSection}
            className="procurement-evaluation"
            id="evaluasi"
            aria-labelledby="evaluasi-heading"
          >
            <div className="procurement-evaluation-heading">
              <h2 id="evaluasi-heading">Evaluasi</h2>
              <div className="evaluation-switch" role="group" aria-label="Pilih modul evaluasi">
                <button
                  className={evaluation === "hea" ? "selected" : ""}
                  aria-pressed={evaluation === "hea"}
                  onClick={() => setParams({ tab: "hea" })}
                >
                  HEA
                </button>
                <button
                  className={evaluation === "harga" ? "selected" : ""}
                  aria-pressed={evaluation === "harga"}
                  onClick={() => setParams({ tab: "harga" })}
                >
                  Harga Timpang
                </button>
              </div>
            </div>
            {evaluation === "hea" ? (
              <HEAPanel procurement={p} ResultView={HEAResult} />
            ) : (
              <PDPanel procurement={p} ResultView={ResultPanel} />
            )}
          </section>
          <Modal
            open={vendorOpen}
            onOpenChange={setVendorOpen}
            title="Tambah vendor"
            fallbackFocus="[data-add-vendor]"
          >
            <form onSubmit={addVendor}>
              <div className="field">
                <label htmlFor="vendorName">Nama badan usaha</label>
                <input
                  id="vendorName"
                  value={vendorName}
                  onChange={(event) => setVendorName(event.target.value)}
                  required
                  maxLength={256}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setVendorOpen(false)}>
                  Batal
                </button>
                <button className="btn primary">Tambah vendor</button>
              </div>
            </form>
          </Modal>
        </div>
      </main>
    </div>
  );
}
