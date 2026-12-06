import type { ProcurementUseCases } from "../../modules/procurement/application/commands";
import type { ProcurementGateway } from "../../modules/procurement/application/ports";
import type {
  ProcurementData,
  ProcurementQueries,
} from "../../modules/procurement/application/queries";
import type { DocumentsUseCases } from "../../modules/documents/application/commands";
import type { DocumentsGateway } from "../../modules/documents/application/ports";
import type { DocumentsData, DocumentsQueries } from "../../modules/documents/application/queries";
import type { HEAUseCases } from "../../modules/hea/application/commands";
import type {
  HEAGateway,
  SavedScenarioGateway,
  WhatIfReportWriter,
} from "../../modules/hea/application/ports";
import type { HEAData, HEAQueries } from "../../modules/hea/application/queries";
import type { HEACalculator } from "../../modules/hea/application/calculation";
import type { PriceDeviationUseCases } from "../../modules/price-deviation/application/commands";
import type { PriceDeviationGateway } from "../../modules/price-deviation/application/ports";
import type {
  PriceDeviationData,
  PriceDeviationQueries,
} from "../../modules/price-deviation/application/queries";
import type { HistoricalPricesUseCases } from "../../modules/historical-prices/application/commands";
import type {
  HistoricalDrivePort,
  HistoricalPricesGateway,
  OeWorkbookPort,
} from "../../modules/historical-prices/application/ports";
import type {
  HistoricalPricesData,
  HistoricalPricesQueries,
} from "../../modules/historical-prices/application/queries";
import type { EvaluationsUseCases } from "../../modules/evaluations/application/commands";
import type { EvaluationsGateway } from "../../modules/evaluations/application/ports";
import type {
  EvaluationsData,
  EvaluationsQueries,
} from "../../modules/evaluations/application/queries";
import type { ReadStore } from "../../shared/kernel/read-store";
import type { Delay } from "../../shared/kernel/binary-source";
import type { IntakeData } from "../../modules/documents/domain/intake";
import type { A5IntakeUseCases } from "../../modules/documents/application/intake-commands";
import type {
  A5ExtractionPort,
  A5PublicationPort,
  IntakeAssets,
  IntakeStore,
} from "../../modules/documents/application/intake-ports";
import type { DocumentProcessing, ReviewWorkflow } from "../../modules/documents/application/ports";
import type { OwnerEstimatePort } from "../../modules/documents/application/owner-estimate-ports";
import type { OfferSpreadsheetPort } from "../../modules/documents/application/offer-spreadsheet-ports";
import type { FolderIntakeUseCases } from "../../modules/documents/application/folder-commands";
import type {
  DriveBatchStore,
  DriveFolderPort,
  FolderCheckStore,
} from "../../modules/documents/application/folder-ports";
import type { FolderCheckData } from "../../modules/documents/domain/folder";
import type { DriveBatchUseCases } from "../../modules/documents/application/drive-batch-commands";
import type { DriveBatchData } from "../../modules/documents/domain/drive-batch";
interface ModuleAccess<Commands, Data> {
  readonly commands: Commands;
  readonly queries: ReadStore<Data>;
}
export interface ApplicationDependencies {
  procurement: { gateway: ProcurementGateway; queries: ProcurementQueries };
  documents: { gateway: DocumentsGateway; queries: DocumentsQueries };
  hea: {
    gateway: HEAGateway;
    queries: HEAQueries;
    calculator: HEACalculator;
    scenarios: SavedScenarioGateway;
    /** Writes the What-if PDF. */
    report: WhatIfReportWriter;
  };
  priceDeviation: { gateway: PriceDeviationGateway; queries: PriceDeviationQueries };
  historicalPrices: {
    gateway: HistoricalPricesGateway;
    queries: HistoricalPricesQueries;
    /** Drive folders of OE Historis; only the mock runtime offers them. */
    drive?: HistoricalDrivePort;
    /** Writes and downloads the OE file of an OE Workspace. */
    workbook: OeWorkbookPort;
  };
  evaluations: { gateway: EvaluationsGateway; queries: EvaluationsQueries };
  intake: {
    store: IntakeStore;
    assets: IntakeAssets;
    extraction: A5ExtractionPort;
    publication: A5PublicationPort;
  };
  folders: { store: FolderCheckStore; drive: DriveFolderPort; batches: DriveBatchStore };
  processing: DocumentProcessing;
  ownerEstimate: OwnerEstimatePort;
  offerSpreadsheet: OfferSpreadsheetPort;
  reviewWorkflow: ReviewWorkflow;
  delay: Delay;
}
export interface Application {
  procurement: ModuleAccess<ProcurementUseCases, ProcurementData>;
  documents: ModuleAccess<DocumentsUseCases, DocumentsData>;
  hea: ModuleAccess<HEAUseCases, HEAData>;
  priceDeviation: ModuleAccess<PriceDeviationUseCases, PriceDeviationData>;
  historicalPrices: ModuleAccess<HistoricalPricesUseCases, HistoricalPricesData>;
  evaluations: ModuleAccess<EvaluationsUseCases, EvaluationsData>;
  intake: ModuleAccess<A5IntakeUseCases, IntakeData>;
  folders: ModuleAccess<FolderIntakeUseCases, FolderCheckData>;
  driveBatches: ModuleAccess<DriveBatchUseCases, DriveBatchData>;
}
