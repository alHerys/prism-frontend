import { decimal, normalize } from "../../../shared/kernel/validation";

/**
 * An exact non-negative decimal: value × 10^-places. Sums, halves and products of decimals are
 * exact, so the Bantuan Estimasi needs no rounding.
 */
export interface Exact {
  value: bigint;
  places: number;
}

export const exact = (text: string): Exact => {
  decimal(text);
  const [whole, fraction = ""] = normalize(text).split(".");
  return { value: BigInt((whole || "0") + fraction), places: fraction.length };
};
const scaled = (a: Exact, places: number) => a.value * 10n ** BigInt(places - a.places);
export const plus = (a: Exact, b: Exact): Exact => {
  const places = Math.max(a.places, b.places);
  return { value: scaled(a, places) + scaled(b, places), places };
};
export const times = (a: Exact, b: Exact): Exact => ({
  value: a.value * b.value,
  places: a.places + b.places,
});
export const half = (a: Exact): Exact =>
  a.value % 2n
    ? { value: a.value * 5n, places: a.places + 1 }
    : { value: a.value / 2n, places: a.places };
export const compare = (a: Exact, b: Exact) => {
  const places = Math.max(a.places, b.places);
  const x = scaled(a, places),
    y = scaled(b, places);
  return x < y ? -1 : x > y ? 1 : 0;
};
export const text = ({ value, places }: Exact) => {
  const digits = value.toString().padStart(places + 1, "0");
  return normalize(places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits);
};
