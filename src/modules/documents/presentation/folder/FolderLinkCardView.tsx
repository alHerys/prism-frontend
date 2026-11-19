import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId } from "react";
import type { ReactNode } from "react";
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
  resume,
  onResume,
  onEdit,
  onCheck,
  onCancel,
  onKeep,
  onDiscard,
}: {
  state: FolderCheckState;
  /** The review batch that still has work, for "Lanjutkan review". */
  resume?: { folder: string; done: number; total: number };
  onResume: () => void;
  onEdit: (link: string) => void;
  onCheck: () => void;
  onCancel: () => void;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const titleId = useId();
  const messageId = useId();
  const checking = state.phase === "checking";
  const failure = state.phase === "failed" ? folderCheckMessages[state.error] : undefined;
  const inUse =
    state.phase === "in-use"
      ? `Folder ini sudah dipakai di Pengadaan ${state.check.usedBy.map((user) => user.name).join(", ")}.`
      : undefined;
  const underField = failure?.place === "field" || Boolean(inUse);
  return (
    <section className="panel folder-link-card" aria-labelledby={titleId}>
      <h2 id={titleId}>Link Google Drive</h2>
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
            aria-label="Link Google Drive"
            placeholder="Tempel link folder Google Drive"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={state.link}
            readOnly={checking}
            aria-invalid={failure?.place === "field" && failure.tone === "error" ? true : undefined}
            aria-describedby={underField ? messageId : undefined}
            onChange={(event) => onEdit(event.target.value)}
          />
        </div>
        {/* One button that turns into Batal, so focus stays on it. The second click of a
            double-click on "Periksa folder" must not cancel the check it started. */}
        <Button
          type={checking ? "button" : "submit"}
          disabled={!checking && !state.link.trim()}
          onClick={checking ? (event) => event.detail < 2 && onCancel() : undefined}
        >
          {checking ? "Batal" : "Periksa folder"}
        </Button>
      </form>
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
          {failure.action && (
            <Button className="small" onClick={onCheck}>
              {failure.action}
            </Button>
          )}
        </Notice>
      )}
      {resume && (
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
