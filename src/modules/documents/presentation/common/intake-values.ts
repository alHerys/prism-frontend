import { toPercent, toRatio } from "../../../../shared/formatting/review-input";
import type { A5IntakeUseCases } from "../../application/intake-commands";
import type { IntakeItem } from "../../domain/intake";
import type { A5Field } from "../../domain/models";

type ValuePatch = Parameters<A5IntakeUseCases["edit"]>[2];

/** The figures of an imported Form A5 as typed: TKDN as a percentage, the rest as stored. */
export function typedIntakeValues(item: IntakeItem) {
  const percent = item.percentInputs ?? {
    tkdn_barang: item.values.tkdn_barang ? toPercent(item.values.tkdn_barang) : "",
    tkdn_jasa: item.values.tkdn_jasa ? toPercent(item.values.tkdn_jasa) : "",
  };
  return { ...item.values, ...percent };
}

/** The edit for one typed figure; a TKDN percentage keeps what was typed beside its ratio. */
export function intakeValuePatch(item: IntakeItem, key: A5Field, value: string): ValuePatch {
  if (key !== "tkdn_barang" && key !== "tkdn_jasa")
    return { values: { ...item.values, [key]: value } };
  const typed = typedIntakeValues(item);
  let ratio: string;
  try {
    ratio = value ? toRatio(value) : "";
  } catch {
    ratio = "invalid";
  }
  return {
    values: { ...item.values, [key]: ratio },
    percentInputs: { tkdn_barang: typed.tkdn_barang, tkdn_jasa: typed.tkdn_jasa, [key]: value },
  };
}
