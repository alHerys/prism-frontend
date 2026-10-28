import { A5IntakeReviewView } from "./a5-intake/A5IntakeReviewView";
import { useA5IntakeReview } from "./a5-intake/useA5IntakeReview";
import "./a5-intake.css";
export function A5IntakeReview() {
  const model = useA5IntakeReview();
  return <A5IntakeReviewView {...model} />;
}
