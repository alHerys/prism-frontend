// Display only: values arrive as exact decimal strings and are rounded half up for people.
const MINUS = "−";
const grouped = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Rounds a decimal string half up (away from zero) to `places` decimals. */
function rounded(value: string, places: number) {
  const negative = value.trim().startsWith("-");
  const [whole, decimals = ""] = value.trim().replace(/^-/, "").split(".");
  const kept = BigInt((whole || "0") + decimals.slice(0, places).padEnd(places, "0"));
  const next = (decimals[places] ?? "0") >= "5" ? 1n : 0n;
  const digits = (kept + next).toString().padStart(places + 1, "0");
  return {
    negative: negative && kept + next > 0n,
    whole: digits.slice(0, digits.length - places),
    decimals: digits.slice(digits.length - places),
  };
}

/** A table amount: "300.000.000", or "–" for zero. */
export function amount(value: string) {
  const { negative, whole } = rounded(value, 0);
  return whole === "0" ? "–" : (negative ? MINUS : "") + grouped(whole);
}

/** "Rp1.261.794.759". */
export function rupiah(value: string) {
  const { negative, whole } = rounded(value, 0);
  return `${negative ? MINUS : ""}Rp${grouped(whole)}`;
}

/** "+Rp35.461.961", "−Rp2.000" or "Rp0". */
export function signedRupiah(value: string) {
  const { negative, whole } = rounded(value, 0);
  if (whole === "0") return "Rp0";
  return `${negative ? MINUS : "+"}Rp${grouped(whole)}`;
}

/** Sign of a decimal string once rounded to whole rupiah: −1, 0 or 1. */
export function rupiahSign(value: string) {
  const { negative, whole } = rounded(value, 0);
  return whole === "0" ? 0 : negative ? -1 : 1;
}

/** A ratio as a percentage with two decimals: "0.4" → "40,00%". */
export function percent(ratio: string) {
  const [whole, decimals = ""] = ratio.trim().split(".");
  const shifted = `${whole}${decimals.slice(0, 2).padEnd(2, "0")}.${decimals.slice(2)}`;
  const { whole: integer, decimals: fraction } = rounded(shifted, 2);
  return `${integer.replace(/^0+(?=\d)/, "")},${fraction}%`;
}

/** Whole rupiah as a number of millions, for chart scales only. */
export function millions(value: string) {
  return Number(rounded(value, 0).whole) / 1_000_000;
}

/** Whole rupiah for an input field: "390.000.000", or "0". */
export function rupiahDigits(value: string) {
  const { negative, whole } = rounded(value, 0);
  return (negative ? MINUS : "") + grouped(whole);
}
