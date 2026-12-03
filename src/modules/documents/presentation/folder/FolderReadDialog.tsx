import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Circle } from "@phosphor-icons/react/dist/csr/Circle";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { MinusCircle } from "@phosphor-icons/react/dist/csr/MinusCircle";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useEffect, useState } from "react";
import { Button } from "../../../../shared/ui/button";
import { fileIcons } from "../../../../shared/ui/drive-folder/drive-files";
import { GoogleDriveMark } from "../../../../shared/ui/google-drive-mark";
import { Modal } from "../../../../shared/ui/modal";
import type {
  FolderCheckState,
  FolderFileProgress,
  FolderItem,
  FolderItemBefore,
  FolderListing,
  ReadyFolderCheck,
} from "../../domain/folder";
import {
  OUTCOME_LABELS,
  fileOutcome,
  fileSteps,
  readingSummary,
  timeLeftOfFolder,
} from "./folder-reading";
import "./folder-read.css";

/** What the pop-up shows: the choice, the reading of the chosen files, or the end summary. */
export type FolderReadView =
  | { phase: "choosing"; listing: FolderListing }
  | Omit<Extract<FolderCheckState, { phase: "reading" }>, "procurementId" | "link" | "sinceTakeId">
  | { phase: "summary"; check: ReadyFolderCheck };

const TAGS: Record<FolderItemBefore, { label: string; tone?: "new" | "failed" }> = {
  NEW: { label: "Baru", tone: "new" },
  CHANGED: { label: "Berubah", tone: "new" },
  NOT_READ: { label: "Belum terbaca", tone: "failed" },
  READ: { label: "Sudah dibaca" },
  NOT_CHOSEN: { label: "Tidak dipilih" },
};

function ItemIcon({ format }: { format: FolderItem["format"] }) {
  const Icon = fileIcons[format];
  return <Icon size={18} className={`folder-read-icon is-${format}`} aria-hidden="true" />;
}

/** The folder's items, a box each; a subfolder or another kind of file cannot be chosen. */
function Choice({
  listing,
  onRead,
  onCancel,
}: {
  listing: FolderListing;
  onRead: (fileIds: string[]) => void;
  onCancel: () => void;
}) {
  const readable = listing.items.filter((item) => item.readable);
  const [picked, setPicked] = useState(
    () => new Set(readable.filter((item) => item.chosen).map((item) => item.id)),
  );
  const all = readable.length > 0 && picked.size === readable.length;
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <>
      <div className="folder-read-head">
        <p className="folder-read-count">Pilih berkas yang dibaca</p>
        <label className="folder-read-all">
          <input
            type="checkbox"
            checked={all}
            disabled={!readable.length}
            ref={(node) => {
              if (node) node.indeterminate = picked.size > 0 && !all;
            }}
            onChange={() => setPicked(new Set(all ? [] : readable.map((item) => item.id)))}
          />
          Semua
        </label>
      </div>
      <ul className="folder-read-list">
        {listing.items.map((item) =>
          item.readable ? (
            <li key={item.id} className="folder-read-row">
              <label className="folder-read-row-head is-pick">
                <input
                  type="checkbox"
                  checked={picked.has(item.id)}
                  onChange={() => toggle(item.id)}
                />
                <ItemIcon format={item.format} />
                <span className="folder-read-name" title={item.name}>
                  {item.name}
                </span>
                {item.before && (
                  <span
                    className={`folder-read-badge${TAGS[item.before].tone ? ` is-${TAGS[item.before].tone}` : ""}`}
                  >
                    {TAGS[item.before].label}
                  </span>
                )}
              </label>
            </li>
          ) : (
            <li key={item.id} className="folder-read-row is-off">
              <div className="folder-read-row-head">
                <input
                  type="checkbox"
                  disabled
                  aria-label={`${item.name}: ${item.format === "FOLDER" ? "Subfolder tidak dibaca" : "Jenis berkas tidak dibaca"}`}
                />
                <ItemIcon format={item.format} />
                <span className="folder-read-name" title={item.name}>
                  {item.name}
                </span>
                <span className="folder-read-status">
                  {item.format === "FOLDER"
                    ? "Subfolder tidak dibaca"
                    : "Jenis berkas tidak dibaca"}
                </span>
              </div>
            </li>
          ),
        )}
      </ul>
      <div className="folder-read-foot">
        <Button onClick={onCancel}>Batal</Button>
        <Button
          variant="primary"
          disabled={!picked.size}
          onClick={() => onRead(readable.map((item) => item.id).filter((id) => picked.has(id)))}
        >
          Baca {picked.size} berkas
        </Button>
      </div>
    </>
  );
}

const STEP_ICONS = {
  DONE: <Check size={14} weight="bold" aria-hidden="true" />,
  NOW: <CircleNotch className="loading-indicator" size={14} aria-hidden="true" />,
  TODO: <Circle size={14} aria-hidden="true" />,
};

/** One chosen file: waiting, its steps while it is read, then what it turned out to be. */
function FileRow({ item, progress }: { item: FolderItem; progress: FolderFileProgress }) {
  const outcome = progress.state === "DONE" ? fileOutcome(progress) : undefined;
  const status = outcome ? (outcome.failed ? "failed" : "done") : progress.state.toLowerCase();
  return (
    <li className={`folder-read-row is-${status}`}>
      <div className="folder-read-row-head">
        <ItemIcon format={item.format} />
        <span className="folder-read-name" title={item.name}>
          {item.name}
        </span>
        <span className="folder-read-status">
          {progress.state === "WAITING" && "Menunggu"}
          {progress.state === "READING" && (
            <CircleNotch size={16} className="loading-indicator" aria-hidden="true" />
          )}
          {outcome && (
            <>
              {outcome.failed ? (
                <WarningCircle size={16} aria-hidden="true" />
              ) : (
                <Check size={16} aria-hidden="true" />
              )}
              {outcome.label}
            </>
          )}
        </span>
      </div>
      {progress.state === "READING" && (
        <ol className="folder-read-steps" aria-label={`Langkah membaca ${item.name}`}>
          {fileSteps(item.format, progress).map((step, index) => (
            <li
              key={index}
              data-state={step.state}
              aria-current={step.state === "NOW" ? "step" : undefined}
            >
              {STEP_ICONS[step.state]}
              {step.label}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** Seconds since `from`, counted every second. */
function useElapsed(from: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, (now - from) / 1000);
}

function Reading({
  view,
  onCancel,
}: {
  view: Extract<FolderReadView, { phase: "reading" }>;
  onCancel: () => void;
}) {
  const progress = view.progress ?? { read: 0, total: view.fileIds.length };
  const states = new Map((progress.files ?? []).map((file) => [file.id, file]));
  const items = new Map(view.listing.items.map((item) => [item.id, item]));
  const left = timeLeftOfFolder(progress, useElapsed(view.startedAt));
  return (
    <>
      <p className="folder-read-count" role="status">
        Membaca berkas {progress.read} dari {progress.total}
      </p>
      <span className="folder-read-bar" aria-hidden="true">
        <span
          style={{ width: `${progress.total ? (100 * progress.read) / progress.total : 0}%` }}
        />
      </span>
      <ul className="folder-read-list">
        {view.fileIds.flatMap((id) => {
          const item = items.get(id);
          if (!item) return [];
          const state = states.get(id) ?? { id, name: item.name, state: "WAITING" as const };
          return [<FileRow key={id} item={item} progress={state} />];
        })}
      </ul>
      <div className="folder-read-foot">
        <span className="folder-read-soft">{left}</span>
        <Button onClick={onCancel}>Batal</Button>
      </div>
    </>
  );
}

function Summary({
  check,
  onRetry,
  onShow,
}: {
  check: ReadyFolderCheck;
  onRetry: (fileIds: string[]) => void;
  onShow: () => void;
}) {
  const summary = readingSummary(check.files);
  const tiles = [
    {
      label: OUTCOME_LABELS.OE,
      count: summary.counts.OE,
      icon: <FileXls size={20} className="is-XLSX" />,
    },
    {
      label: OUTCOME_LABELS.VENDOR_BID,
      count: summary.counts.VENDOR_BID,
      icon: <FileXls size={20} className="is-XLSX" />,
    },
    {
      label: OUTCOME_LABELS.FORM_A5,
      count: summary.counts.FORM_A5,
      icon: <FilePdf size={20} className="is-PDF" />,
    },
    {
      label: OUTCOME_LABELS.UNUSED,
      count: summary.counts.UNUSED,
      icon: <MinusCircle size={20} className="is-OTHER" />,
    },
  ];
  return (
    <div className="folder-read-summary">
      <p className="folder-read-done">
        <Check size={20} aria-hidden="true" /> {summary.total} berkas selesai diperiksa
      </p>
      <ul className="folder-read-tiles">
        {tiles.map((tile) => (
          <li key={tile.label} className={tile.count ? undefined : "is-zero"}>
            {tile.icon}
            <strong>{tile.count}</strong>
            <span>{tile.label}</span>
          </li>
        ))}
      </ul>
      {summary.failed.map((file) => (
        <div key={file.id} className="folder-read-failed" role="alert">
          <WarningCircle size={20} aria-hidden="true" />
          <span>
            <strong title={file.name}>{file.name}</strong>
            <span>Berkas belum bisa dibaca.</span>
          </span>
          <Button className="small" onClick={() => onRetry([file.id])}>
            Coba lagi
          </Button>
        </div>
      ))}
      <div className="folder-read-foot">
        <Button variant="primary" className="folder-read-show" onClick={onShow}>
          Lihat hasil
        </Button>
      </div>
    </div>
  );
}

/**
 * The pop-up of a Folder Pengadaan check, as large as the Vendor document dialog: the files to read
 * are chosen first, then each chosen file shows its steps while it is read, then the end summary.
 * The card behind it keeps the progress.
 */
export function FolderReadDialog({
  folder,
  view,
  onRead,
  onRetry,
  onShow,
  onCancel,
}: {
  folder: string;
  view: FolderReadView;
  onRead: (fileIds: string[]) => void;
  onRetry: (fileIds: string[]) => void;
  onShow: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      className="folder-read-dialog"
      open
      onOpenChange={(open) => {
        if (open) return;
        // Escape never stops a reading by mistake; Batal does.
        if (view.phase === "choosing") onCancel();
        if (view.phase === "summary") onShow();
      }}
      title={
        <>
          <GoogleDriveMark size={22} /> {folder}
        </>
      }
    >
      {view.phase === "choosing" && (
        <Choice listing={view.listing} onRead={onRead} onCancel={onCancel} />
      )}
      {view.phase === "reading" && <Reading view={view} onCancel={onCancel} />}
      {view.phase === "summary" && <Summary check={view.check} onRetry={onRetry} onShow={onShow} />}
    </Modal>
  );
}
