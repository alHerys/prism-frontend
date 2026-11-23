import type { NewProcurement, Procurement } from "../../../modules/procurement/domain/models";
import type { LocalStore } from "../state/store";
import { copy } from "../../../shared/kernel/validation";
import { nextProcurementNumber } from "../../../modules/procurement/domain/numbering";
import {
  validateProcurement,
  validateVendor,
} from "../../../modules/procurement/domain/validation";
export async function createProcurement(store: LocalStore, input: NewProcurement) {
  const valid = validateProcurement(input);
  const now = new Date();
  const p: Procurement = {
    ...valid,
    number: nextProcurementNumber(
      store.state.procurements.map((existing) => existing.number),
      now,
    ),
    id: store.id("proc"),
    createdAt: now.toISOString(),
    preferenceRevision: 0,
    preferenceConfirmed: false,
  };
  store.state.procurements.unshift(p);
  store.event({
    procurementId: p.id,
    module: "PROCUREMENT",
    type: "CREATED",
    summary: `Pengadaan ${p.name} dibuat`,
  });
  store.emit();
  return copy(p);
}
export async function addVendor(
  store: LocalStore,
  procurementId: string,
  name: string,
  afterSave?: (procurementId: string) => void,
) {
  return store.transaction(() => {
    store.proc(procurementId);
    validateVendor(
      name,
      store.state.vendors.filter((v) => v.procurementId === procurementId).map((v) => v.name),
    );
    const v = {
      id: store.id("vendor"),
      procurementId,
      name: name.trim(),
      createdAt: new Date().toISOString(),
    };
    store.state.vendors.push(v);
    store.event({
      procurementId,
      module: "PROCUREMENT",
      type: "VENDOR_ADDED",
      summary: `Vendor ${name} ditambahkan`,
    });
    afterSave?.(procurementId);
    store.emit();
    return copy(v);
  });
}
