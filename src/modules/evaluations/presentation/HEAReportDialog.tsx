import { useEffect, useRef, useState } from "react";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { PdfPreviewDialog } from "../../../shared/ui/pdf-preview-dialog";
import type { PdfFile } from "../../../shared/ui/pdf-preview-dialog";
import { useEvaluationsCommands } from "./binding";
import type { Snapshot } from "../domain/models";
import "./hea-report-dialog.css";

export function HEAReportDialog({
  snapshot,
  onClose,
}: {
  snapshot: Snapshot;
  onClose: () => void;
}) {
  const commands = useEvaluationsCommands();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const exportExcel = async () => {
    setExportError("");
    setExporting(true);
    try {
      await commands.exportSnapshot(snapshot);
    } catch (failure) {
      // Keep the PDF preview; the failure belongs to the export, not to the preview.
      setExportError(failure instanceof Error ? failure.message : "Excel belum dapat dibuat.");
    } finally {
      setExporting(false);
    }
  };
  return (
    <PdfPreviewDialog
      title="Detail perhitungan HEA"
      closeLabel="Tutup detail HEA"
      preparing="Menyiapkan laporan PDF…"
      frameTitle="PDF detail perhitungan HEA"
      render={() => commands.previewHEA(snapshot)}
      filename={`Perhitungan-HEA-${snapshot.id}.pdf`}
      download={(pdf) => (
        <ExportMenu pdf={pdf} exporting={exporting} onExcel={() => void exportExcel()} />
      )}
      actionError={exportError}
      onClose={onClose}
    />
  );
}

function ExportMenu({
  pdf,
  exporting,
  onExcel,
}: {
  pdf: PdfFile;
  exporting: boolean;
  onExcel: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div
      className="hea-report-export"
      ref={menuRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        className="btn small"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={exporting}
        onClick={() => setOpen((value) => !value)}
      >
        {exporting ? "Mengekspor…" : "Ekspor"}
        <CaretDown size={16} aria-hidden="true" />
      </button>
      {open ? (
        <div className="hea-report-menu" role="menu">
          <a role="menuitem" href={pdf.url} download={pdf.filename} onClick={() => setOpen(false)}>
            PDF
          </a>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              onExcel();
            }}
          >
            Excel
          </button>
        </div>
      ) : null}
    </div>
  );
}
