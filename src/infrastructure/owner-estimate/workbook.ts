import type { OeWorkbookPort } from "../../modules/historical-prices/application/ports";
import { downloadBytes } from "../browser/download";

/** The OE writer, loaded with ExcelJS only when an OE is written. */
export function createOeWorkbook(now: () => Date = () => new Date()): OeWorkbookPort {
  return {
    write: async (oe) => {
      const { writeOwnerEstimateXlsx } = await import("./writer");
      return new Uint8Array(await writeOwnerEstimateXlsx(oe, now()));
    },
    download: downloadBytes,
  };
}
