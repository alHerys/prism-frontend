export const publicViews = new Set([
  "src/modules/procurement/presentation/ProcurementList",
  "src/modules/procurement/presentation/VendorCollection",
  "src/modules/procurement/presentation/NewProcurementDialog",
  "src/modules/documents/presentation/A5IntakeReview",
  "src/modules/documents/presentation/DriveBatchReview",
  "src/modules/documents/presentation/A5DropArea",
  "src/modules/documents/presentation/FolderLinkCard",
  "src/modules/documents/presentation/VendorDocumentDialog",
  "src/modules/documents/presentation/Review",
  "src/modules/documents/presentation/DocumentTable",
  "src/modules/documents/presentation/UploadPanel",
  "src/modules/hea/presentation/HEAPanel",
  "src/modules/hea/presentation/WhatIfList",
  "src/modules/hea/presentation/WhatIfWorkspace",
  "src/modules/price-deviation/presentation/PDPanel",
  "src/modules/historical-prices/presentation/BankPage",
  "src/modules/historical-prices/presentation/CalculatorPage",
  "src/modules/historical-prices/presentation/WorkspacePicker",
  "src/modules/historical-prices/presentation/OeWorkspacePage",
  "src/modules/evaluations/presentation/ResultPanel",
  "src/modules/evaluations/presentation/SnapshotInputs",
]);

export const publicContracts = new Set([
  "src/modules/procurement/domain/models",
  "src/modules/procurement/application/commands",
  "src/modules/procurement/application/ports",
  "src/modules/procurement/application/queries",
  "src/modules/procurement/application/use-cases",
  "src/modules/documents/domain/models",
  "src/modules/documents/application/commands",
  "src/modules/documents/application/ports",
  "src/modules/documents/application/queries",
  "src/modules/documents/application/use-cases",
  "src/modules/hea/domain/models",
  "src/modules/hea/application/commands",
  "src/modules/hea/application/ports",
  "src/modules/hea/application/queries",
  "src/modules/hea/application/use-cases",
  "src/modules/price-deviation/domain/models",
  "src/modules/price-deviation/application/commands",
  "src/modules/price-deviation/application/ports",
  "src/modules/price-deviation/application/queries",
  "src/modules/price-deviation/application/use-cases",
  "src/modules/historical-prices/domain/models",
  "src/modules/historical-prices/application/commands",
  "src/modules/historical-prices/application/ports",
  "src/modules/historical-prices/application/queries",
  "src/modules/historical-prices/application/use-cases",
  "src/modules/evaluations/domain/models",
  "src/modules/evaluations/application/commands",
  "src/modules/evaluations/application/ports",
  "src/modules/evaluations/application/queries",
  "src/modules/evaluations/application/use-cases",
]);
export const publicBindings = new Set([
  "src/modules/procurement/presentation/binding",
  "src/modules/documents/presentation/binding",
  "src/modules/hea/presentation/binding",
  "src/modules/price-deviation/presentation/binding",
  "src/modules/historical-prices/presentation/binding",
  "src/modules/evaluations/presentation/binding",
]);
export const adapterFactories = new Set([
  "src/infrastructure/local/runtime",
  "src/infrastructure/browser/workspace-preferences",
  "src/infrastructure/local/session/mock-session",
  "src/infrastructure/pertamina/runtime",
  "src/infrastructure/http/runtime",
  "src/infrastructure/http/session-port",
  "src/modules/evaluations/infrastructure/browser-exporter",
]);
export function isTestSource(file) {
  return (
    /\.(test|stories)$/.test(file) ||
    /(?:^|\/)testing\//.test(file) ||
    file.endsWith("/test-session") ||
    file.endsWith("/test-setup")
  );
}
