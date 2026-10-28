import type { ProcurementUseCases } from "./commands";
import type { ProcurementGateway } from "./ports";

export function createProcurementUseCases(gateway: ProcurementGateway): ProcurementUseCases {
  return {
    createProcurement: (...args: Parameters<ProcurementGateway["createProcurement"]>) =>
      gateway.createProcurement(...args),
    addVendor: (...args: Parameters<ProcurementGateway["addVendor"]>) => gateway.addVendor(...args),
  };
}
