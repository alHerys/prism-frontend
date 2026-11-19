import { DriveBatchReviewView } from "./drive/DriveBatchReviewView";
import { useDriveBatchReview } from "./drive/useDriveBatchReview";
import "./drive/drive-batch.css";

/** Review of the files taken from a Folder Pengadaan: one tab for the OE and one per Vendor. */
export function DriveBatchReview() {
  const model = useDriveBatchReview();
  return <DriveBatchReviewView {...model} />;
}
