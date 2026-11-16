import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { shortFungsi } from "../../../shared/kernel/fungsi";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import "./bank.css";
import {
  historicalDocumentStateLabel,
  historicalDocumentStates,
  type HistoricalLibrary,
} from "./bank-overview";
import type { BankPageModel } from "./view-models";

export function HistoricalLibraryPanel({
  library,
  openDraftId,
  continueDraft,
}: {
  library: HistoricalLibrary;
  openDraftId: string | undefined;
  continueDraft: BankPageModel["continueDraft"];
}) {
  return (
    <section className="panel bank-library" aria-labelledby="bank-library-title">
      <div className="bank-panel-head">
        <h2 id="bank-library-title">Dokumen historis</h2>
      </div>
      <dl className="bank-library-states">
        {historicalDocumentStates.map((state) => (
          <div key={state} data-state={state}>
            <dt>{historicalDocumentStateLabel[state]}</dt>
            <dd>{library.counts[state]}</dd>
          </div>
        ))}
      </dl>
      {library.open.length ? (
        <ul className="bank-library-open" aria-label="Draft">
          {library.open.map(({ document, state }) => (
            <li key={document.id} data-current={document.id === openDraftId}>
              <FileXls size={18} aria-hidden="true" />
              <span className="bank-library-text">
                <strong>{document.name}</strong>
                <span>
                  {[document.functionName && shortFungsi(document.functionName), document.period]
                    .filter(Boolean)
                    .join(" · ") || "–"}
                </span>
              </span>
              <span className="bank-status-word" data-state={state}>
                {historicalDocumentStateLabel[state]}
              </span>
              <button type="button" className="btn small" onClick={() => continueDraft(document)}>
                Lanjutkan
                <span className="sr-only"> {document.name}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="bank-none">Tidak ada Draft</p>
      )}
    </section>
  );
}
