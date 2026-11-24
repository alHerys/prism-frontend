/**
 * Where an OE detail table is printed: two header rows, then one row per line. The OE writer and
 * the synthetic OE and Penawaran files share it, so an Item Pekerjaan sits on the same row in each.
 */
export const OE_DETAIL = { headerRow: 8, firstRow: 10 } as const;
export const OE_COLUMNS = {
  no: "A",
  bab: "B",
  group: "C",
  item: "D",
  volume: "E",
  unit: "F",
  priceMaterial: "G",
  priceServices: "H",
  amountMaterial: "I",
  amountServices: "J",
} as const;
/** Fills of the detail table, as ARGB. */
export const OE_FILLS = {
  oeHead: "FFB4C2D3",
  offerHead: "FFBDD7EE",
  bab: "FFD9D9D9",
  subtotal: "FFFFFF00",
} as const;
