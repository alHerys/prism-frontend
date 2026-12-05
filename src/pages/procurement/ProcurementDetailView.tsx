import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { ResultPanel } from "../../modules/evaluations/presentation/ResultPanel";
import { useEffect, useRef, useState } from "react";
import type { ComponentProps, RefObject } from "react";
import { Link } from "react-router";
import "../../shared/styles/focus.css";
import { EmptyState as Empty } from "../../shared/ui/empty-state";
import { Modal } from "../../shared/ui/modal";
import { SkipToContent } from "../../shared/ui/skip-to-content";
import { HEAPanel } from "../../modules/hea/presentation/HEAPanel";
import { PDPanel } from "../../modules/price-deviation/presentation/PDPanel";
import type { ProcurementDetailModel } from "./view-models";
import { ProcurementWorkHeader } from "./ProcurementWorkHeader";
import { findDocumentCard, ProcurementWorkspace } from "./ProcurementWorkspace";
import { ProcurementActivity } from "./ProcurementActivity";
import { activityStage, detailStages, stageAt, WorkStageRail } from "./WorkStageRail";
import { WorkStageDrawer } from "./WorkStageDrawer";
import { useNarrowViewport } from "../../shared/ui/viewport";
import type { DocumentCard } from "./WorkStageRail";
import "./procurement.css";

/** How long a card of Dokumen stays lit after its OE or Vendor row is chosen. */
export const highlightMs = 1600;

interface Lit {
  target: HTMLElement;
  timer: number;
}

/** Puts out the light of a card of Dokumen, if one is lit. */
function unlight(lit: RefObject<Lit | undefined>) {
  if (!lit.current) return;
  window.clearTimeout(lit.current.timer);
  lit.current.target.removeAttribute("data-highlight");
  lit.current = undefined;
}

/** The Leaderboard HEA, with a way into What-if when What-if starts from this result. */
function HEAResult({
  canOpenWhatIf,
  ...props
}: ComponentProps<typeof ResultPanel> & { canOpenWhatIf: boolean }) {
  return (
    <ResultPanel
      {...props}
      actions={
        canOpenWhatIf && (
          <Link className="btn" to={`/what-if/${props.procurement.id}?dari=pengadaan`}>
            <SlidersHorizontal aria-hidden="true" />
            What-if
          </Link>
        )
      }
    />
  );
}

export function ProcurementDetailView({
  tab,
  stageSearch,
  stages,
  p,
  vendorOpen,
  setVendorOpen,
  vendorName,
  setVendorName,
  docs,
  vendors,
  addVendor,
  dateTime,
  events,
}: ProcurementDetailModel) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A stage chosen below its content brings the Evaluator back to the top of the new stage.
  const [focusHeading, setFocusHeading] = useState(false);
  useEffect(() => {
    if (!focusHeading) return;
    heading.current?.focus();
    setFocusHeading(false);
  }, [focusHeading, tab]);
  const narrow = useNarrowViewport();
  const content = useRef<HTMLElement>(null);
  // An OE or Vendor row of the rail lights up its card for a moment once Dokumen shows it. Beside the
  // column the page stays where it is; from the drawer below 1024 px, where the card can be wholly
  // out of sight, the page moves just enough to show it.
  const [card, setCard] = useState<DocumentCard>();
  const lit = useRef<Lit>(undefined);
  useEffect(() => () => unlight(lit), []);
  useEffect(() => {
    if (!card || tab !== "dokumen") return;
    const target = content.current && findDocumentCard(content.current, card);
    setCard(undefined);
    if (!target) return;
    unlight(lit);
    if (narrow) {
      const { top, bottom } = target.getBoundingClientRect();
      if (bottom <= 0 || top >= window.innerHeight) target.scrollIntoView({ block: "nearest" });
    }
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    // Read the layout once so the light starts again when the same card is chosen twice.
    void target.offsetWidth;
    target.setAttribute("data-highlight", "");
    lit.current = { target, timer: window.setTimeout(() => unlight(lit), highlightMs) };
  }, [card, tab, narrow]);
  if (!p || !stages)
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
  // Riwayat Aktivitas has no status and no stage before or after it.
  const ordered = tab === activityStage.tab ? undefined : stageAt(stages, tab);
  const before = ordered && detailStages[ordered.index - 1];
  const after = ordered && detailStages[ordered.index + 1];
  const previous = before && { tab: before.tab, ...stageAt(stages, before.tab) };
  const next = after && { tab: after.tab, ...stageAt(stages, after.tab) };
  const rail = { procurementId: p.id, stages, tab, stageSearch };
  return (
    <div className="work-screen">
      <SkipToContent />
      <ProcurementWorkHeader procurement={p} vendorCount={vendors.length} dateTime={dateTime} />
      <main className="page procurement-detail-page" id="main-content" tabIndex={-1}>
        <div className="procurement-stage-layout">
          {narrow ? (
            <WorkStageDrawer label={ordered?.label ?? activityStage.label}>
              {(close) => (
                <WorkStageRail
                  {...rail}
                  onDocumentCard={(chosen) => {
                    setCard(chosen);
                    close.toCard();
                  }}
                  onChoose={close.toButton}
                />
              )}
            </WorkStageDrawer>
          ) : (
            <div className="procurement-stage-side">
              <WorkStageRail {...rail} onDocumentCard={setCard} />
            </div>
          )}
          <section
            ref={content}
            className="procurement-stage-content"
            aria-labelledby="tahap-heading"
          >
            <div className="procurement-stage-heading">
              <h2 id="tahap-heading" ref={heading} tabIndex={-1}>
                {ordered?.label ?? activityStage.label}
              </h2>
              {!ordered && (
                <Link className="procurement-activity-all" to="/riwayat">
                  Semua
                </Link>
              )}
              {ordered?.status === "locked" && (
                <Link className="btn" to={stageSearch("dokumen")}>
                  Buka Dokumen
                </Link>
              )}
            </div>
            {tab === "dokumen" ? (
              <ProcurementWorkspace
                procurement={p}
                documents={docs}
                vendors={vendors}
                onAddVendor={() => setVendorOpen(true)}
              />
            ) : tab === "hea" ? (
              <HEAPanel procurement={p} ResultView={HEAResult} />
            ) : tab === "harga" ? (
              <PDPanel procurement={p} ResultView={ResultPanel} />
            ) : (
              <ProcurementActivity events={events} dateTime={dateTime} />
            )}
            {ordered && (
              <div className="procurement-stage-steps">
                {previous && (
                  <Link
                    className="btn"
                    to={stageSearch(previous.tab)}
                    onClick={() => setFocusHeading(true)}
                  >
                    <ArrowLeft aria-hidden="true" />
                    {previous.label}
                  </Link>
                )}
                {next && (
                  <Link
                    className="btn procurement-stage-next"
                    to={stageSearch(next.tab)}
                    onClick={() => setFocusHeading(true)}
                  >
                    {next.label}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                )}
              </div>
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
