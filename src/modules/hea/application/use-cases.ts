import type { HEAUseCases } from "./commands";
import type { HEAGateway, SavedScenarioGateway, WhatIfReportWriter } from "./ports";
import { buildWhatIfReport } from "./what-if-report";
import type { HEACalculator } from "./calculation";
import { createWhatIf } from "./what-if";
import type { Delay } from "../../../shared/kernel/binary-source";
import type { Preferences } from "../domain/models";

export function createHEAUseCases(
  gateway: HEAGateway,
  delay: Delay,
  calculator: HEACalculator,
  scenarios: SavedScenarioGateway,
  report: WhatIfReportWriter,
): HEAUseCases {
  const whatIf = createWhatIf(calculator);
  return {
    whatIf,
    saveScenario: async (workspace, input) =>
      scenarios.save(whatIf.scenarioDraft(workspace, input)),
    removeScenario: (id) => scenarios.remove(id),
    previewWhatIf: (input) => report.pdf(buildWhatIfReport(input)),
    setPreferences: (...args: Parameters<HEAGateway["setPreferences"]>) =>
      gateway.setPreferences(...args),
    confirmPreferences: (...args: Parameters<HEAGateway["confirmPreferences"]>) =>
      gateway.confirmPreferences(...args),
    evaluateHEA: async (...args: Parameters<HEAGateway["evaluateHEA"]>) => {
      await delay(450);
      return gateway.evaluateHEA(...args);
    },
    evaluateWithPreferences: async (input: {
      procurementId: string;
      preferences: Preferences;
      expectedRevision: number;
      documentIds: string[];
    }) => {
      const saved = await gateway.setPreferences(
        input.procurementId,
        input.preferences,
        input.expectedRevision,
      );
      await gateway.confirmPreferences(saved.id, saved.preferenceRevision);
      await delay(450);
      return gateway.evaluateHEA(saved.id, input.documentIds);
    },
  };
}
