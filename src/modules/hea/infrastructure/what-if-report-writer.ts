import type { WhatIfReportWriter } from "../application/ports";

/** The What-if PDF writer, loaded with pdf-lib only when a PDF is made. */
export function createWhatIfReportWriter(): WhatIfReportWriter {
  return {
    pdf: async (report) => {
      const { renderWhatIfPdf } = await import("./what-if-pdf");
      return renderWhatIfPdf(report);
    },
  };
}
