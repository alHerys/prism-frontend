import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import type { ReactNode, Ref } from "react";
import { Button } from "../button";
import type { FolderCheckProgress } from "../../kernel/drive-folder";
import type { FolderCheckMessage } from "./messages";
import "./drive-folder.css";
import { GoogleDriveMark } from "../google-drive-mark";

/** A message about the link or the check, with an action such as "Coba lagi" after it. */
export function DriveNotice({
  id,
  message,
  className,
  children,
}: {
  id?: string;
  message: Pick<FolderCheckMessage, "text" | "tone">;
  className: string;
  children?: ReactNode;
}) {
  const Icon = message.tone === "error" ? WarningCircle : Warning;
  return (
    <div id={id} className={className} data-tone={message.tone} role="alert">
      <Icon size={18} weight="fill" aria-hidden="true" />
      <span>{message.text}</span>
      {children}
    </div>
  );
}

/** Where a folder is read: the link field and "Periksa folder", which turns into Batal. */
export function DriveLinkForm({
  link,
  placeholder = "Tempel link folder Google Drive",
  checking,
  invalid,
  describedBy,
  inputRef,
  onEdit,
  onCheck,
  onCancel,
}: {
  link: string;
  placeholder?: string;
  checking: boolean;
  invalid?: boolean;
  /** The message under the field. */
  describedBy?: string;
  inputRef?: Ref<HTMLInputElement>;
  onEdit: (link: string) => void;
  onCheck: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="folder-link-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!checking) onCheck();
      }}
    >
      <div className="folder-link-input">
        <GoogleDriveMark size={18} />
        <input
          ref={inputRef}
          aria-label="Link Google Drive"
          placeholder={placeholder}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={link}
          readOnly={checking}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onEdit(event.target.value)}
        />
      </div>
      {/* One button that turns into Batal, so focus stays on it. The second click of a
        double-click on "Periksa folder" must not cancel the check it started. Batal turns
        the button back into "Periksa folder" before the click ends, so the click must not
        go on to submit the form. */}
      <Button
        type={checking ? "button" : "submit"}
        disabled={!checking && !link.trim()}
        onClick={
          checking
            ? (event) => {
                event.preventDefault();
                if (event.detail < 2) onCancel();
              }
            : undefined
        }
      >
        {checking ? "Batal" : "Periksa folder"}
      </Button>
    </form>
  );
}

/**
 * "Membaca berkas 3 dari 8" once the folder is listed; until then, "Memeriksa folder…". While the
 * Evaluator chooses the files to read, "Pilih berkas yang dibaca".
 */
export function DriveCheckProgress({
  progress,
  choosing,
}: {
  progress?: FolderCheckProgress;
  choosing?: boolean;
}) {
  return (
    <div className="folder-link-progress" role="status">
      {choosing ? (
        <>
          <span className="folder-link-meter" aria-hidden="true">
            <span style={{ width: 0 }} />
          </span>
          <span>Pilih berkas yang dibaca</span>
        </>
      ) : progress ? (
        <>
          <span className="folder-link-meter" aria-hidden="true">
            <span
              style={{ width: `${progress.total ? (100 * progress.read) / progress.total : 0}%` }}
            />
          </span>
          <span>
            Membaca berkas {progress.read} dari {progress.total}
          </span>
        </>
      ) : (
        <>
          <CircleNotch className="loading-indicator" size={18} aria-hidden="true" />
          <span>Memeriksa folder…</span>
        </>
      )}
    </div>
  );
}
