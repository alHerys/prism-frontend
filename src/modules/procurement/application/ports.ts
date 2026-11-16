import type { NewProcurement, Procurement, Vendor } from "../domain/models";

export interface ProcurementGateway {
  createProcurement(input: NewProcurement): Promise<Procurement>;
  addVendor(procurementId: string, name: string): Promise<Vendor>;
}
