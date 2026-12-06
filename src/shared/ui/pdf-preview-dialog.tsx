import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Modal } from "./modal";
import "./pdf-preview-dialog.css";

export type PdfFile = { url: string; filename: string };

/**
 * Previews the PDF the caller makes, once on opening and again on Coba lagi. The dialog owns
 * its blob URL and releases it on closing; neither bytes nor URL enter session stores.
 */
export function PdfPreviewDialog({
  title,
  render,
  filename,
  onClose,
  closeLabel = "Tutup",
  preparing = "Menyiapkan PDF…",
  frameTitle = `PDF ${title}`,
  download,
  actionError,
}: {
  title: string;
  render: () => Promise<Uint8Array>;
  filename: string;
  onClose: () => void;
  closeLabel?: string;
  preparing?: string;
  frameTitle?: string;
  /** Takes the place of Unduh PDF beside Buka PDF, such as a menu that adds Excel. */
  download?: (pdf: PdfFile) => ReactNode;
  /** A failure of the caller's own action; the preview stays. */
  actionError?: string;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  // iPhone Safari and others say false here; undefined (older browsers, jsdom) keeps the preview.
  const [viewer] = useState(() => navigator.pdfViewerEnabled !== false);
  // The PDF shows what the caller had when the dialog opened, also on Coba lagi.
  const [make] = useState(() => render);
  useEffect(() => {
    let cancelled = false;
    let resource = "";
    void make()
      .then((bytes) => {
        if (cancelled) return;
        resource = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
        );
        setUrl(resource);
      })
      .catch((failure) => {
        if (!cancelled)
          setError(failure instanceof Error ? failure.message : "PDF belum dapat dibuat.");
      });
    return () => {
      cancelled = true;
      if (resource) URL.revokeObjectURL(resource);
    };
  }, [make, attempt]);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      className="pdf-preview-dialog"
    >
      <button
        className="icon-button pdf-preview-close"
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X size={22} aria-hidden="true" />
      </button>
      {error ? (
        <div className="pdf-preview-state" role="alert">
          <p>{error}</p>
          <button
            className="btn"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Coba lagi
          </button>
        </div>
      ) : !url ? (
        <div className="pdf-preview-state" role="status">
          {preparing}
        </div>
      ) : (
        <>
          {viewer || download ? (
            <div className="pdf-preview-actions">
              {viewer ? <OpenPdf url={url} size="small" /> : null}
              {download ? (
                download({ url, filename })
              ) : (
                <DownloadPdf url={url} filename={filename} size="small" />
              )}
            </div>
          ) : null}
          {actionError ? (
            <p className="pdf-preview-action-error" role="alert">
              {actionError}
            </p>
          ) : null}
          {viewer ? (
            <embed
              className="pdf-preview-frame"
              src={`${url}#view=FitH`}
              type="application/pdf"
              title={frameTitle}
            />
          ) : (
            <div className="pdf-preview-state">
              <OpenPdf url={url} />
              <DownloadPdf url={url} filename={filename} />
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function OpenPdf({ url, size }: { url: string; size?: "small" }) {
  return (
    <a className={size ? "btn small" : "btn"} href={url} target="_blank" rel="noreferrer">
      <ArrowSquareOut size={18} aria-hidden="true" />
      Buka PDF
    </a>
  );
}

function DownloadPdf({ url, filename, size }: { url: string; filename: string; size?: "small" }) {
  return (
    <a className={size ? "btn small" : "btn"} href={url} download={filename}>
      <DownloadSimple size={18} aria-hidden="true" />
      Unduh PDF
    </a>
  );
}
