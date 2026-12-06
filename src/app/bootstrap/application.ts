import { createA5IntakeUseCases } from "../../modules/documents/application/intake-use-cases";
import { createFolderIntakeUseCases } from "../../modules/documents/application/folder-use-cases";
import { createDriveBatchUseCases } from "../../modules/documents/application/drive-batch-use-cases";
import type { SnapshotExporter } from "../../modules/evaluations/application/ports";
import type { Application, ApplicationDependencies } from "./contracts";
import { createProcurementUseCases } from "../../modules/procurement/application/use-cases";
import { createDocumentsUseCases } from "../../modules/documents/application/use-cases";
import { createHEAUseCases } from "../../modules/hea/application/use-cases";
import { createPriceDeviationUseCases } from "../../modules/price-deviation/application/use-cases";
import { createHistoricalPricesUseCases } from "../../modules/historical-prices/application/use-cases";
import { createEvaluationsUseCases } from "../../modules/evaluations/application/use-cases";
import { oeStatusOf } from "../../modules/historical-prices/domain/oe-workspace";

export function createApplication(
  runtime: ApplicationDependencies,
  exporter: SnapshotExporter,
): Application {
  // A Draft closes the OE upload only while the Pengadaan has no OE; one uploaded elsewhere wins.
  const oeWorkspaceDraft = (procurementId: string) => {
    const bank = runtime.historicalPrices.queries.getSnapshot();
    return oeStatusOf(procurementId, bank.workspaceDrafts, bank.documents) === "draft";
  };
  const documents = createDocumentsUseCases({
    gateway: runtime.documents.gateway,
    processing: runtime.processing,
    prices: runtime.priceDeviation.gateway,
    ownerEstimate: runtime.ownerEstimate,
    offerSpreadsheet: runtime.offerSpreadsheet,
    reviewWorkflow: runtime.reviewWorkflow,
    oeWorkspaceDraft,
  });
  const evaluations = createEvaluationsUseCases(
    runtime.evaluations.gateway,
    runtime.procurement.queries,
    exporter,
  );
  return {
    procurement: {
      commands: createProcurementUseCases(runtime.procurement.gateway),
      queries: runtime.procurement.queries,
    },
    intake: {
      commands: createA5IntakeUseCases({
        store: runtime.intake.store,
        assets: runtime.intake.assets,
        extraction: runtime.intake.extraction,
        publication: runtime.intake.publication,
        reviewWorkflow: runtime.reviewWorkflow,
      }),
      queries: runtime.intake.store,
    },
    folders: {
      commands: createFolderIntakeUseCases({ ...runtime.folders, assets: runtime.intake.assets }),
      queries: runtime.folders.store,
    },
    driveBatches: {
      commands: createDriveBatchUseCases({
        store: runtime.folders.batches,
        assets: runtime.intake.assets,
        extraction: runtime.intake.extraction,
        publication: runtime.intake.publication,
        drive: runtime.folders.drive,
        ownerEstimate: runtime.ownerEstimate,
        offerSpreadsheet: runtime.offerSpreadsheet,
        vendors: runtime.procurement.gateway,
        reviewWorkflow: runtime.reviewWorkflow,
        oeWorkspaceDraft,
      }),
      queries: runtime.folders.batches,
    },
    documents: { commands: documents, queries: runtime.documents.queries },
    hea: {
      commands: createHEAUseCases(
        runtime.hea.gateway,
        runtime.delay,
        runtime.hea.calculator,
        runtime.hea.scenarios,
        runtime.hea.report,
      ),
      queries: runtime.hea.queries,
    },
    priceDeviation: {
      commands: createPriceDeviationUseCases(runtime.priceDeviation.gateway, runtime.delay),
      queries: runtime.priceDeviation.queries,
    },
    historicalPrices: {
      commands: createHistoricalPricesUseCases({
        gateway: runtime.historicalPrices.gateway,
        delay: runtime.delay,
        documents: documents,
        evaluations: evaluations,
        drive: runtime.historicalPrices.drive,
        workbook: runtime.historicalPrices.workbook,
      }),
      queries: runtime.historicalPrices.queries,
    },
    evaluations: { commands: evaluations, queries: runtime.evaluations.queries },
  };
}
