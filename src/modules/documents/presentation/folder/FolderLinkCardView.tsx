import { ArrowsClockwise } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId, useRef } from "react";
import type { ReactNode } from "react";
import { dateTime } from "../../../../shared/formatting/display";
import { Button } from "../../../../shared/ui/button";
import type { FolderCheckState } from "../../domain/folder";
import { folderCheckMessages } from "./messages";
import type { FolderCheckMessage } from "./messages";

function Notice({
  id,
  message,
  className,
  children,
}: {
  id: string;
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

export function FolderLinkCardView({
  state,
  linked,
  resume,
  onResume,
  onEdit,
  onCheck,
  onRecheck,
  onCancel,
  onChangeLink,
  onKeep,
  onDiscard,
}: {
  state: FolderCheckState;
  /** The linked folder, shown instead of the link field. */
  linked?: { name: string; url: string; takenAt: string; files: number };
  /** The review batch that still has work, for "Lanjutkan review". */
  resume?: { folder: string; done: number; total: number };
  onResume: () => void;
  onEdit: (link: string) => void;
  onCheck: () => void;
  onRecheck: () => void;
  onCancel: () => void;
  onChangeLink: () => void;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const titleId = useId();
  const messageId = useId();
  // "Ganti link" removes its own button, so focus moves to the link field that replaces it.
  const focusField = useRef(false);
  const checking = state.phase === "checking";
  const failure = state.phase === "failed" ? folderCheckMessages[state.error] : undefined;
  const inUse =
    state.phase === "in-use"
      ? `Folder ini sudah dipakai di Pengadaan ${state.check.usedBy.map((user) => user.name).join(", ")}.`
      : undefined;
  const underField = failure?.place === "field" || Boolean(inUse);
  return (
    <section className="panel folder-link-card" aria-labelledby={titleId}>
      {/* The tab above names the card; the heading stays for screen readers. */}
      <h2 id={titleId} className="sr-only">
        Link Google Drive
      </h2>
      {linked ? (
        <div className="folder-link-linked">
          <GoogleDriveLogo size={24} aria-hidden="true" />
          <div className="folder-link-linked-text">
            <a href={linked.url} target="_blank" rel="noreferrer">
              {linked.name}
            </a>
            <span>
              Diambil {dateTime(linked.takenAt)} · {linked.files} berkas
            </span>
          </div>
          <span className="folder-link-actions">
            {/* One review batch at a time: its documents are finished before checking again. */}
            {resume && !checking ? (
              <Button onClick={onResume}>Lanjutkan review</Button>
            ) : (
              // Like "Periksa folder", it turns into Batal while the folder is checked.
              <Button
                onClick={(event) => {
                  if (!checking) onRecheck();
                  else if (event.detail < 2) onCancel();
                }}
              >
                {checking ? (
                  "Batal"
                ) : (
                  <>
                    <ArrowsClockwise size={18} aria-hidden="true" /> Periksa lagi
                  </>
                )}
              </Button>
            )}
            {/* The folder stays until the documents taken from it are reviewed. */}
            <Button
              variant="quiet"
              disabled={checking || Boolean(resume)}
              onClick={() => {
                focusField.current = true;
                onChangeLink();
              }}
            >
              Ganti link
            </Button>
          </span>
        </div>
      ) : (
        <form
          className="folder-link-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!checking) onCheck();
          }}
        >
          <div className="folder-link-input">
            <LinkSimple size={18} aria-hidden="true" />
            <input
              ref={(node) => {
                if (!node || !focusField.current) return;
                focusField.current = false;
                node.focus();
              }}
              aria-label="Link Google Drive"
              placeholder="Tempel link folder Google Drive"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={state.link}
              readOnly={checking}
              aria-invalid={
                failure?.place === "field" && failure.tone === "error" ? true : undefined
              }
              aria-describedby={underField ? messageId : undefined}
              onChange={(event) => onEdit(event.target.value)}
            />
          </div>
          {/* One button that turns into Batal, so focus stays on it. The second click of a
            double-click on "Periksa folder" must not cancel the check it started. Batal turns
            the button back into "Periksa folder" before the click ends, so the click must not
            go on to submit the form. */}
          <Button
            type={checking ? "button" : "submit"}
            disabled={!checking && !state.link.trim()}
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
      )}
      {state.phase === "checking" && (
        <div className="folder-link-progress" role="status">
          {state.progress ? (
            <>
              <span className="folder-link-meter" aria-hidden="true">
                <span style={{ width: `${(100 * state.progress.read) / state.progress.total}%` }} />
              </span>
              <span>
                Membaca berkas {state.progress.read} dari {state.progress.total}
              </span>
            </>
          ) : (
            <>
              <CircleNotch className="loading-indicator" size={18} aria-hidden="true" />
              <span>Memeriksa folder…</span>
            </>
          )}
        </div>
      )}
      {failure && (
        <Notice
          id={messageId}
          message={failure}
          className={failure.place === "banner" ? "folder-link-banner" : "folder-link-message"}
        >
          {/* A linked folder already offers "Periksa lagi" next to its name. */}
          {failure.action && !(linked && failure.action === "Periksa lagi") && (
            <Button className="small" onClick={onCheck}>
              {failure.action}
            </Button>
          )}
        </Notice>
      )}
      {resume && !linked && (
        <div className="folder-link-resume">
          <GoogleDriveLogo size={20} aria-hidden="true" />
          <strong>{resume.folder}</strong>
          <span>
            {resume.done} dari {resume.total} selesai
          </span>
          <Button className="small" onClick={onResume}>
            Lanjutkan review
          </Button>
        </div>
      )}
      {inUse && (
        <Notice
          id={messageId}
          message={{ text: inUse, tone: "warning" }}
          className="folder-link-message"
        >
          <span className="folder-link-actions">
            <Button className="small" onClick={onKeep}>
              Tetap pakai
            </Button>
            <Button className="small" variant="quiet" onClick={onDiscard}>
              Batal
            </Button>
          </span>
        </Notice>
      )}
    </section>
  );
}
