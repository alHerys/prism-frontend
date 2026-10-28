import type { PriceDeviationGateway } from "./ports";
export interface PriceDeviationUseCases {
  selectGroup: PriceDeviationGateway["selectGroup"];
  reviewPairs: PriceDeviationGateway["reviewPairs"];
  confirmPairs: PriceDeviationGateway["confirmPairs"];
  evaluateDeviation: PriceDeviationGateway["evaluateDeviation"];
}
