/** What tells an OE review from a Rincian Penawaran review on the shared page. */
export interface SpreadsheetProfile {
  title: string;
  className?: string;
}

export const offerProfile: SpreadsheetProfile = {
  title: "Rincian Penawaran",
  className: "offer-review",
};
export const oeProfile: SpreadsheetProfile = { title: "Owner Estimate" };
