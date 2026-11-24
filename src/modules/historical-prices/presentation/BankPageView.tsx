import { Calculator } from "@phosphor-icons/react/dist/csr/Calculator";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Table } from "@phosphor-icons/react/dist/csr/Table";
import { Link } from "react-router";
import "./bank.css";
import { HeaderAction } from "../../../shared/ui/header-action";
import { HistoricalDraft } from "./HistoricalDraft";
import { HistoricalLibraryPanel } from "./HistoricalLibraryPanel";
import { HistoricalUpload } from "./HistoricalUpload";
import { bankRoutes } from "./routes";
import type { BankPageModel } from "./view-models";

export function BankPageView(model: BankPageModel) {
  const { state, library, workspace, showUpload, openUpload, error, notice, busy } = model;
  return (
    <div className="page bank-page">
      <HeaderAction>
        <button className="btn" onClick={openUpload}>
          <Plus size={17} />
          Tambah OE Historis
        </button>
      </HeaderAction>
      {!showUpload && error && (
        <p role="alert" className="bank-notice bank-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="bank-notice">
          {notice}
        </p>
      )}
      {!showUpload && busy && (
        <p role="status" className="bank-notice">
          <CircleNotch size={16} className="spin" /> {busy}…
        </p>
      )}
      <HistoricalUpload {...model} />
      <HistoricalDraft {...model} />
      <nav className="bank-tools" aria-label="Alat Bank Data OE">
        <Link className="bank-tool" to={bankRoutes.calculator}>
          <span className="bank-tool-icon" aria-hidden="true">
            <Calculator size={28} />
          </span>
          <strong>Kalkulator OE</strong>
          <span className="bank-tool-meta">{state.historicalItems.length} Referensi Historis</span>
        </Link>
        <Link className="bank-tool" to={bankRoutes.workspace}>
          <span className="bank-tool-icon" aria-hidden="true">
            <Table size={28} />
          </span>
          <strong>OE Workspace</strong>
          <span className="bank-tool-meta">
            {workspace.draft} Draft · {workspace.done} Selesai
          </span>
        </Link>
      </nav>
      <HistoricalLibraryPanel
        library={library}
        openDraftId={model.draft?.id}
        continueDraft={model.continueDraft}
      />
    </div>
  );
}
