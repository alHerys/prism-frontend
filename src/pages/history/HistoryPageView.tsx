import "./history.css";
import { HistoryActivity } from "./HistoryActivity";
import { HistoryStatistics } from "./HistoryStatistics";
import type { HistoryPageModel } from "./view-models";

export function HistoryPageView(model: HistoryPageModel) {
  return (
    <div className="page history-page">
      <HistoryStatistics {...model} />
      <HistoryActivity {...model} />
    </div>
  );
}
