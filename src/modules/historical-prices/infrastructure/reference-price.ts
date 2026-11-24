import Decimal from "decimal.js";
import type { HistoricalItem } from "../domain/models";

/** Harga Satuan of a Referensi Historis: Material plus Jasa, an empty price counted as 0. */
export const referencePrice = (item: Pick<HistoricalItem, "material" | "service">) =>
  new Decimal(item.material ?? 0).plus(item.service ?? 0).toFixed();
