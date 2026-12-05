import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { Circle } from "@phosphor-icons/react/dist/csr/Circle";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { Question } from "@phosphor-icons/react/dist/csr/Question";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XCircle } from "@phosphor-icons/react/dist/csr/XCircle";
import { useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "../../../../shared/ui/button";
import { SelectField } from "../../../../shared/ui/select-field";
import { FileName, UnusedFiles, fileIcons } from "../../../../shared/ui/drive-folder/drive-files";
import { GoogleDriveMark } from "../../../../shared/ui/google-drive-mark";
import { Modal } from "../../../../shared/ui/modal";
import { folderPreview } from "../../domain/folder-preview";
import type { ProcurementDocuments } from "../../domain/folder-preview";
import type {
  FolderCheckState,
  FolderFile,
  FolderFileProgress,
  FolderItem,
  FolderItemBefore,
  FolderListing,
  ReadyFolderCheck,
} from "../../domain/folder";
import { OUTCOME_LABELS, fileOutcome, fileSteps, timeLeftOfFolder } from "./folder-reading";
import "./folder-read.css";

/** Periksa lagi: how many files were taken from this folder before, and what the Pengadaan has. */
export interface FolderRecheck {
  alreadyTaken: number;
  documents: ProcurementDocuments;
}

/** What the pop-up shows: the choice, the reading of the chosen files, or what can be taken. */
export type FolderReadView =
  | { phase: "choosing"; listing: FolderListing }
  | Omit<Extract<FolderCheckState, { phase: "reading" }>, "procurementId" | "link" | "sinceTakeId">
  | { phase: "ready"; check: ReadyFolderCheck; taking: boolean; takeFailed: boolean };

const STEPS = ["Pilih berkas", "Baca berkas", "Ambil berkas"];
const STEP_OF: Record<FolderReadView["phase"], number> = { choosing: 0, reading: 1, ready: 2 };

/** The three steps on the left: done ones ticked, the one under way marked; none can be clicked. */
function Steps({ now }: { now: number }) {
  return (
    <ol className="folder-read-rail" aria-label="Langkah">
      {STEPS.map((title, index) => (
        <li
          key={title}
          data-state={index < now ? "done" : index === now ? "now" : "todo"}
          aria-current={index === now ? "step" : undefined}
        >
          <span className="folder-read-rail-status" aria-hidden="true">
            {index < now && <Check size={12} weight="bold" />}
          </span>
          {title}
        </li>
      ))}
    </ol>
  );
}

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

/** A red row with Coba lagi: a file that could not be read, or a pengambilan that failed. */
function Failure({
  disabled,
  onRetry,
  children,
}: {
  disabled?: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <div className="folder-read-failed" role="alert">
      <WarningCircle size={20} aria-hidden="true" />
      {children}
      <Button className="small" disabled={disabled} onClick={onRetry}>
        Coba lagi
      </Button>
    </div>
  );
}

type LineState = "ada" | "sudah ada" | "belum ada";

/**
 * One line of the checklist: ticked when the Pengadaan gets the document from the folder or already
 * has it, crossed when it still lacks it.
 */
function Line({
  label,
  file,
  has = false,
  children,
}: {
  label: string;
  file: FolderFile | null;
  /** The Pengadaan already has this document (after Periksa lagi). */
  has?: boolean;
  /** In place of the file name, such as the choice of OE. */
  children?: ReactNode;
}) {
  const state: LineState = file
    ? file.alreadyPresent
      ? "sudah ada"
      : "ada"
    : has
      ? "sudah ada"
      : "belum ada";
  const present = state !== "belum ada";
  return (
    <li
      className={`folder-read-line${present ? "" : " is-missing"}`}
      aria-label={`${label}: ${state}`}
    >
      {present ? (
        <CheckCircle size={18} weight="fill" className="folder-read-yes" aria-hidden="true" />
      ) : (
        <XCircle size={18} weight="fill" className="folder-read-no" aria-hidden="true" />
      )}
      <span className="folder-read-line-label">{label}</span>
      <span className="folder-read-line-file">
        {children ??
          (file ? (
            <>
              <FileName file={file} />
              {file.alreadyPresent && <span className="badge">Sudah ada</span>}
            </>
          ) : (
            <span className={present ? "folder-read-soft" : "folder-read-none"}>
              {present ? "Sudah ada" : "Belum ada"}
            </span>
          ))}
      </span>
    </li>
  );
}

/** A part of the checklist with its heading: the OE, a Vendor, or files without a Vendor name. */
function Part({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="folder-read-part" role="group" aria-labelledby={id}>
      <h4 id={id}>
        {icon}
        {title}
      </h4>
      <ul>{children}</ul>
    </section>
  );
}

/**
 * Ambil berkas: the files that could not be read, with Coba lagi, then a checklist of the OE and
 * each Vendor, then what is not used. Batal or closing drops the result; nothing is kept before
 * "Ambil N berkas".
 */
function Take({
  view,
  recheck,
  procurementHasOE,
  onRetry,
  onTake,
  onClose,
}: {
  view: Extract<FolderReadView, { phase: "ready" }>;
  recheck?: FolderRecheck;
  procurementHasOE: boolean;
  onRetry: (fileIds: string[]) => void;
  onTake: (oeFileId: string | null) => void;
  onClose: () => void;
}) {
  const { check, taking, takeFailed } = view;
  const [oeFileId, setOeFileId] = useState<string | null>(null);
  const documents = recheck?.documents;
  const preview = useMemo(
    () => folderPreview(check.files, oeFileId, documents, procurementHasOE),
    [check.files, oeFileId, documents, procurementHasOE],
  );
  const { oeOptions, vendors, unknownVendor, unused, failed, taken, missing } = preview;
  // A file that could not be read still shows where it belongs: its document is missing.
  const noInput = !oeOptions.length && !vendors.length && !unknownVendor.length && !failed.length;
  const unchanged = recheck && !check.files.length;
  const take = () => onTake(preview.oe?.id ?? null);
  return (
    <>
      <h3 className="folder-read-heading">Ambil berkas</h3>
      {recheck && (
        <p className="folder-read-soft">{recheck.alreadyTaken} berkas sudah diambil sebelumnya</p>
      )}
      {takeFailed && !taking && (
        <Failure onRetry={take}>
          <span>Berkas belum tersimpan.</span>
        </Failure>
      )}
      {failed.map((file) => (
        <Failure key={file.id} disabled={taking} onRetry={() => onRetry([file.id])}>
          <span>
            <strong title={file.name}>{file.name}</strong>
            <span>{OUTCOME_LABELS.FAILED}</span>
          </span>
        </Failure>
      ))}
      {unchanged ? (
        <p className="folder-read-empty">Tidak ada berkas baru atau berubah.</p>
      ) : noInput ? (
        <p className="folder-read-empty">Tidak ada OE, Form A5, atau Rincian Penawaran.</p>
      ) : (
        <div className="folder-read-checklist">
          <Part title="Owner Estimate (OE)">
            {preview.oeKept ? (
              <Line label="OE" file={null} has>
                <span className="folder-read-file-list">
                  {oeOptions.map((file) => (
                    <FileName key={file.id} file={file} />
                  ))}
                </span>
              </Line>
            ) : oeOptions.length > 1 ? (
              <Line label="OE" file={preview.oe}>
                <SelectField
                  ariaLabel={`${oeOptions.length} OE, pilih satu`}
                  value={preview.oe?.id ?? ""}
                  onValueChange={setOeFileId}
                  items={oeOptions.map((file) => ({ value: file.id, label: file.name }))}
                />
              </Line>
            ) : (
              <Line label="OE" file={preview.oe} has={preview.oeInProcurement} />
            )}
          </Part>
          {preview.oeKept && (
            <p className="alert" role="status">
              OE sudah ada di Pengadaan ini. OE dari folder tidak diambil.
            </p>
          )}
          {vendors.map((vendor) => (
            <Part
              key={vendor.name}
              title={vendor.name}
              icon={<BuildingOffice size={16} aria-hidden="true" />}
            >
              <Line label="Form A5" file={vendor.formA5} has={vendor.inProcurement?.formA5} />
              <Line
                label="Rincian Penawaran"
                file={vendor.offer}
                has={vendor.inProcurement?.offer}
              />
            </Part>
          ))}
          {unknownVendor.length > 0 && (
            <Part title="Vendor belum diketahui" icon={<Question size={16} aria-hidden="true" />}>
              {unknownVendor.map((file) => (
                <li key={file.id} className="folder-read-line is-unknown">
                  <FileName file={file} />
                  <span className="badge">tidak diambil</span>
                </li>
              ))}
            </Part>
          )}
        </div>
      )}
      {unused.length > 0 && <UnusedFiles files={unused} open={noInput} />}
      <div className="folder-read-foot">
        {missing > 0 && !unchanged && (
          <span className="folder-read-missing">{missing} dokumen kurang</span>
        )}
        <Button disabled={taking} onClick={onClose}>
          Batal
        </Button>
        <Button variant="primary" disabled={!taken.length || taking} onClick={take}>
          {taking ? "Menyimpan…" : `Ambil ${taken.length} berkas`}
        </Button>
      </div>
    </>
  );
}

/**
 * The pop-up of a Folder Pengadaan check, with its steps on the left: the files to read are chosen
 * first, then each chosen file shows its steps while it is read, then what the folder holds is
 * shown as a checklist and taken. The card behind it keeps the progress.
 */
export function FolderReadDialog({
  folder,
  view,
  recheck,
  procurementHasOE,
  onRead,
  onRetry,
  onTake,
  onCancel,
  onClose,
}: {
  folder: string;
  view: FolderReadView;
  /** Periksa lagi: the files taken from this folder before, and what the Pengadaan has. */
  recheck?: FolderRecheck;
  /** The Pengadaan already has an OE, so the folder's is not taken. */
  procurementHasOE: boolean;
  onRead: (fileIds: string[]) => void;
  onRetry: (fileIds: string[]) => void;
  onTake: (oeFileId: string | null) => void;
  /** Batal while choosing or reading. */
  onCancel: () => void;
  /** Batal or closing at Ambil berkas: the result is dropped. */
  onClose: () => void;
}) {
  return (
    <Modal
      className="folder-read-dialog"
      open
      onOpenChange={(open) => {
        if (open) return;
        // Escape never stops a reading or a pengambilan by mistake; Batal does.
        if (view.phase === "choosing") onCancel();
        if (view.phase === "ready" && !view.taking) onClose();
      }}
      title={
        <>
          <GoogleDriveMark size={22} /> {folder}
        </>
      }
    >
      <div className="folder-read-layout">
        <Steps now={STEP_OF[view.phase]} />
        <div className="folder-read-main">
          {view.phase === "choosing" && (
            <Choice listing={view.listing} onRead={onRead} onCancel={onCancel} />
          )}
          {view.phase === "reading" && <Reading view={view} onCancel={onCancel} />}
          {view.phase === "ready" && (
            <Take
              view={view}
              recheck={recheck}
              procurementHasOE={procurementHasOE}
              onRetry={onRetry}
              onTake={onTake}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
