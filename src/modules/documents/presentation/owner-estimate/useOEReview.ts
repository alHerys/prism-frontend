import { useLocation, useNavigate } from "react-router";
import type { DocumentRecord } from "../../domain/models";
import { useDocumentsCommands } from "../binding";
import { spreadsheetReturnTo } from "../spreadsheet/navigation";
import { useSpreadsheetReview } from "../spreadsheet/useSpreadsheetReview";

export function useOEReview(document: DocumentRecord) {
  const commands = useDocumentsCommands();
  const navigate = useNavigate();
  const location = useLocation();
  return useSpreadsheetReview({
    document,
    stored: document.ownerEstimate?.reviewed ?? document.ownerEstimate?.candidate,
    save: commands.saveAndConfirmOwnerEstimate,
    successMessage: "OE disimpan.",
    onBack: () => {
      void navigate(spreadsheetReturnTo(document, location.state?.reviewReturnTo));
    },
  });
}
export type OEReviewModel = ReturnType<typeof useOEReview>;
