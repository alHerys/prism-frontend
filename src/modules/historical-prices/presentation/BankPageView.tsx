import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import "./bank.css";
import { HeaderAction } from "../../../shared/ui/header-action";
import { HistoricalDraft } from "./HistoricalDraft";
import { HistoricalEstimate } from "./HistoricalEstimate";
import { HistoricalLibraryPanel } from "./HistoricalLibraryPanel";
import { HistoricalUpload } from "./HistoricalUpload";
import { ReferenceBars } from "./ReferenceBars";
import type { BankPageModel } from "./view-models";

export function BankPageView(model: BankPageModel) {
  const { state, library, showUpload, toggleUpload, error, notice, busy } = model;
  return (
    <div className="page bank-page">
      <HeaderAction>
        <button className="btn" aria-expanded={showUpload} onClick={toggleUpload}>
          <Plus size={17} />
          Tambah dokumen historis
        </button>
      </HeaderAction>
      <p className="bank-meta">
        <span>{library.total} dokumen</span>
        <span>{state.historicalItems.length} Referensi Historis</span>
      </p>
      {error && (
        <p role="alert" className="bank-notice bank-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="bank-notice">
          {notice}
        </p>
      )}
      {busy && (
        <p role="status" className="bank-notice">
          <CircleNotch size={16} className="spin" /> {busy}…
        </p>
      )}
      <HistoricalUpload {...model} />
      <HistoricalDraft {...model} />
      <HistoricalEstimate {...model} />
      <div className="bank-summary-grid">
        <HistoricalLibraryPanel
          library={library}
          openDraftId={model.draft?.id}
          continueDraft={model.continueDraft}
        />
        <ReferenceBars
          title="Referensi per satuan"
          rows={model.referencesByUnit}
          active={model.unit}
          onPick={model.setUnit}
        />
        <ReferenceBars title="Referensi per Fungsi" rows={model.referencesByFunction} accented />
      </div>
    </div>
  );
}
