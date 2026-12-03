import { matchPath } from "react-router";

export const secondLevelRoutes = {
  procurementDetail: "/pengadaan/:id",
  vendorDocuments: "/pengadaan/:id/vendor/:vendorId",
  documentReview: "/pengadaan/:id/review/:documentId",
  // Retired: leads to the Pengadaan.
  spreadsheetReading: "/pengadaan/:id/membaca/:readingId",
  a5IntakeReview: "/pengadaan/:id/impor-a5/:batchId",
  driveBatchReview: "/pengadaan/:id/impor-drive/:batchId",
  whatIf: "/what-if/:procurementId",
  oeWorkspace: "/bank/workspace/:procurementId",
} as const;

/** The route alone decides this, so a procurement that does not exist still gets its way out. */
export function isSecondLevelRoute(pathname: string) {
  return Object.values(secondLevelRoutes).some((pattern) => matchPath(pattern, pathname));
}
