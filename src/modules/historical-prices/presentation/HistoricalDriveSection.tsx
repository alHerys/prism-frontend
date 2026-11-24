import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId, useMemo, useSyncExternalStore } from "react";
import { Button } from "../../../shared/ui/button";
import { FileName, UnusedFiles } from "../../../shared/ui/drive-folder/drive-files";
import {
  DriveCheckProgress,
  DriveLinkForm,
  DriveNotice,
} from "../../../shared/ui/drive-folder/drive-link";
import { folderCheckMessages } from "../../../shared/ui/drive-folder/messages";
import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalFolderUseCases } from "../application/commands";
import { historicalFolderPreview } from "../domain/historical-folder";
import type { ReadyHistoricalFolderCheck } from "../domain/historical-folder";

/** In this folder only an OE is used. */
const REASONS = { NOT_INPUT: "Bukan OE" };

function Preview({
  check,
  taking,
  takeFailed,
  onTake,
  onClose,
}: {
  check: ReadyHistoricalFolderCheck;
  taking: boolean;
  takeFailed?: string;
  onTake: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const { oes, unused, taken } = useMemo(() => historicalFolderPreview(check.files), [check]);
  return (
    <section className="bank-drive-preview" aria-labelledby={titleId}>
      <header>
        <GoogleDriveLogo size={20} aria-hidden="true" />
        <h3 id={titleId}>{check.folder.name}</h3>
        <span>
          {check.files.length} berkas · {oes.length} OE
        </span>
      </header>
      {takeFailed && !taking && (
        <div className="folder-preview-banner" role="alert">
          <WarningCircle size={20} weight="fill" aria-hidden="true" />
          <span>{takeFailed}</span>
          <Button className="small" onClick={onTake}>
            Coba lagi
          </Button>
        </div>
      )}
      {oes.length ? (
        <ul className="bank-drive-oes" aria-label="OE">
          {oes.map((file) => (
            <li key={file.id}>
              <FileName file={file} />
              {file.alreadyPresent && <span className="badge">Sudah ada</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="bank-drive-empty">Tidak ada OE.</p>
      )}
      {unused.length > 0 && <UnusedFiles files={unused} open={!oes.length} reasons={REASONS} />}
      <div className="folder-preview-footer">
        <Button disabled={taking} onClick={onClose}>
          Batal
        </Button>
        <Button variant="primary" disabled={!taken.length || taking} onClick={onTake}>
          {taking ? "Menyimpan…" : `Ambil ${taken.length} berkas`}
        </Button>
      </div>
    </section>
  );
}

/**
 * "Link Google Drive" in "Tambah OE Historis": check a folder, see the OE it holds, take them all.
 * The link belongs to no Pengadaan and is forgotten once the dialog closes.
 */
export function HistoricalDriveSection({
  folder,
  disabled,
  onTaken,
}: {
  folder: HistoricalFolderUseCases;
  /** A file is being uploaded. */
  disabled: boolean;
  onTaken: (records: DocumentRecord[]) => void;
}) {
  const state = useSyncExternalStore(folder.subscribe, folder.getSnapshot);
  const labelId = useId();
  const messageId = useId();
  const checking = state.phase === "checking";
  const failure = state.phase === "failed" ? folderCheckMessages[state.error] : undefined;
  async function take() {
    const records = await folder.take();
    if (records) onTaken(records);
  }
  return (
    <div className="bank-drive" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="bank-drive-label">
        <GoogleDriveLogo size={20} aria-hidden="true" /> Link Google Drive
      </span>
      <fieldset disabled={disabled}>
        <DriveLinkForm
          link={state.link}
          checking={checking}
          invalid={failure?.place === "field" && failure.tone === "error"}
          describedBy={failure?.place === "field" ? messageId : undefined}
          onEdit={folder.edit}
          onCheck={() => void folder.check()}
          onCancel={folder.cancel}
        />
      </fieldset>
      {checking && <DriveCheckProgress progress={state.progress} />}
      {failure && (
        <DriveNotice
          id={messageId}
          message={failure}
          className={failure.place === "banner" ? "folder-link-banner" : "folder-link-message"}
        >
          {failure.action && (
            <Button className="small" onClick={() => void folder.check()}>
              {failure.action}
            </Button>
          )}
        </DriveNotice>
      )}
      {state.phase === "ready" && (
        <Preview
          key={state.check.checkId}
          check={state.check}
          taking={Boolean(state.taking)}
          takeFailed={state.takeFailed}
          onTake={() => void take()}
          // Drops the check; the link stays to be corrected or checked again.
          onClose={() => folder.edit(state.link)}
        />
      )}
    </div>
  );
}
