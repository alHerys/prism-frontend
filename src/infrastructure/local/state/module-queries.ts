import { toDocument } from "../documents/document-mapping";
import type { LocalState } from "./state";
import type { ProcurementData } from "../../../modules/procurement/application/queries";
import type { DocumentsData } from "../../../modules/documents/application/queries";
import type { HEAData } from "../../../modules/hea/application/queries";
import type { PriceDeviationData } from "../../../modules/price-deviation/application/queries";
import type { HistoricalPricesData } from "../../../modules/historical-prices/application/queries";
import type { EvaluationsData } from "../../../modules/evaluations/application/queries";
import { projection } from "./projection";
import { bankReferences } from "../historical/bank-references";
import { standardUnit } from "../../../modules/historical-prices/domain/estimate-aid";
import type { LocalStateSource } from "./projection";
function selectProcurement(state: LocalState): ProcurementData {
  return {
    procurements: state.procurements,
    vendors: state.vendors,
    documents: Object.freeze(
      state.documents
        .filter((document) => !document.supersededBy && !document.removedAt)
        .map((document) => Object.freeze(toDocument(document))),
    ),
    snapshots: state.snapshots,
    events: state.events,
  };
}
function selectDocuments(state: LocalState): DocumentsData {
  return {
    documents: Object.freeze(
      state.documents.map((document) => Object.freeze(toDocument(document))),
    ),
    procurements: state.procurements,
    vendors: state.vendors,
  };
}
/** Skenario Tersimpan live in their own session store and are joined in by the runtime. */
function selectHea(state: LocalState): Omit<HEAData, "scenarios"> {
  return {
    documents: Object.freeze(
      state.documents.map((document) => Object.freeze(toDocument(document))),
    ),
    vendors: state.vendors,
    snapshots: state.snapshots,
  };
}
function selectPriceDeviation(state: LocalState): PriceDeviationData {
  return {
    vendors: state.vendors,
    documents: Object.freeze(
      state.documents
        .filter((document) => !document.supersededBy && !document.removedAt)
        .map((document) => Object.freeze(toDocument(document))),
    ),
    snapshots: state.snapshots,
  };
}
function selectHistoricalPrices(state: LocalState): HistoricalPricesData {
  const references = bankReferences(state);
  // One choice per Satuan Standar: the server's summary lists them, the mock runtime gathers them
  // from its references.
  const units = state.bankSummary?.units ?? [
    ...new Set(references.map((item) => standardUnit(item.unit))),
  ];
  return {
    historicalItems: references,
    referenceCount: state.bankSummary?.referenceCount ?? references.length,
    units: Object.freeze([...units].sort((a, b) => a.localeCompare(b, "id-ID"))),
    estimates: state.estimates,
    procurements: state.procurements,
    documents: Object.freeze(
      state.documents.map((document) => Object.freeze(toDocument(document))),
    ),
    workspaceDrafts: state.workspaceDrafts,
  };
}
function selectEvaluations(state: LocalState): EvaluationsData {
  return {
    snapshots: state.snapshots,
    events: state.events,
    procurements: state.procurements,
  };
}
export function createModuleQueries(source: LocalStateSource) {
  return {
    procurement: projection(source, selectProcurement),
    documents: projection(source, selectDocuments),
    hea: projection(source, selectHea),
    priceDeviation: projection(source, selectPriceDeviation),
    historicalPrices: projection(source, selectHistoricalPrices),
    evaluations: projection(source, selectEvaluations),
  };
}
