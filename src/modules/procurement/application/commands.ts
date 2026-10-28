import type { ProcurementGateway } from "./ports";
export interface ProcurementUseCases {
  createProcurement: ProcurementGateway["createProcurement"];
  addVendor: ProcurementGateway["addVendor"];
}
