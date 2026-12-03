import { ArrowsClockwise } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { useId, useRef } from "react";
import { dateTime } from "../../../../shared/formatting/display";
import { Button } from "../../../../shared/ui/button";
import {
  DriveCheckProgress,
  DriveLinkForm,
  DriveNotice as Notice,
} from "../../../../shared/ui/drive-folder/drive-link";
import { folderCheckMessages } from "../../../../shared/ui/drive-folder/messages";
import type { FolderCheckState } from "../../domain/folder";
import { GoogleDriveMark } from "../../../../shared/ui/google-drive-mark";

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
  // Listing, choosing and reading all keep Batal on the card, behind the pop-up.
  const checking =
    state.phase === "checking" || state.phase === "choosing" || state.phase === "reading";
  const failure = state.phase === "failed" ? folderCheckMessages[state.error] : undefined;
  const inUse =
    state.phase === "in-use"
      ? `Folder ini sudah dipakai di Pengadaan ${state.listing.usedBy.map((user) => user.name).join(", ")}.`
      : undefined;
  const underField = failure?.place === "field" || Boolean(inUse);
  return (
    <section
      className={`panel folder-link-card${linked ? "" : " is-empty"}`}
      aria-labelledby={titleId}
    >
      {/* The tab above names the card; the heading stays for screen readers. */}
      <h2 id={titleId} className="sr-only">
        Link Google Drive
      </h2>
      {linked ? (
        <div className="folder-link-linked">
          <GoogleDriveMark size={24} />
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
        <DriveLinkForm
          link={state.link}
          placeholder="Tempel link folder Google Drive yang berisi OE, Rincian Penawaran, dan Form A5"
          checking={checking}
          invalid={failure?.place === "field" && failure.tone === "error"}
          describedBy={underField ? messageId : undefined}
          inputRef={(node) => {
            if (!node || !focusField.current) return;
            focusField.current = false;
            node.focus();
          }}
          onEdit={onEdit}
          onCheck={onCheck}
          onCancel={onCancel}
        />
      )}
      {state.phase === "checking" && <DriveCheckProgress />}
      {state.phase === "choosing" && <DriveCheckProgress choosing />}
      {state.phase === "reading" && (
        <DriveCheckProgress progress={state.progress ?? { read: 0, total: state.fileIds.length }} />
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
          <GoogleDriveMark size={20} />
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
