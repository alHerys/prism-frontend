import { costNames } from "../domain/what-if";
import type { TkdnAdjust } from "../domain/what-if";
import type { HargaTarget } from "./what-if";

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

/** A non-negative decimal string as a whole number of 10^-digits. */
function scaledTo(value: string, digits: number) {
  const [whole, decimals = ""] = value.trim().split(".");
  return BigInt((whole || "0") + decimals.padEnd(digits, "0"));
}

/**
 * How far a cell moved from its Titik Awal value, in 1/`steps` of a percent, rounded half away
 * from zero. A zero Titik Awal has no percent.
 */
function percentSteps(titikAwal: string, value: string, steps: bigint) {
  const digits = Math.max(...[titikAwal, value].map((item) => item.split(".")[1]?.length ?? 0));
  const base = scaledTo(titikAwal, digits);
  if (base === 0n) return undefined;
  const moved = scaledTo(value, digits) - base;
  const size = ((moved < 0n ? -moved : moved) * 200n * steps + base) / (base * 2n);
  return moved < 0n ? -size : size;
}

/** The change from the Titik Awal value for the percent field: "−10,53", "+5,00" or "0,00". */
export function percentChange(titikAwal: string, value: string) {
  const hundredths = percentSteps(titikAwal, value, 100n);
  if (hundredths === undefined) return undefined;
  const digits = (hundredths < 0n ? -hundredths : hundredths).toString().padStart(3, "0");
  const text = `${digits.slice(0, -2)},${digits.slice(-2)}`;
  return hundredths === 0n ? text : `${hundredths < 0n ? MINUS : "+"}${text}`;
}

/** The slider position for a value: its percent change to the nearest 0,5%, within ±50%. */
export function sliderPercent(titikAwal: string, value: string) {
  const halves = percentSteps(titikAwal, value, 2n) ?? 0n;
  return Number(halves < -100n ? -100n : halves > 100n ? 100n : halves) / 2;
}

/** Whole rupiah for an input field: "390.000.000", or "0". */
export function rupiahDigits(value: string) {
  const { negative, whole } = rounded(value, 0);
  return (negative ? MINUS : "") + grouped(whole);
}

/** A ratio as a percentage without trailing zeros, as Preferensi and ambang show: "0.075" → "7,5%". */
export function shortPercent(ratio: string) {
  return percent(ratio).replace(/,?0+%$/, "%");
}

/** The label of a Skenario Tersimpan made from an older Hasil Evaluasi than the latest. */
export const OLD_SCENARIO = "Dibuat dari Hasil Evaluasi lama";

/** Why a Harga Target cannot be reached, as the Harga Target box says it. */
export const unreachableTarget: Record<
  Extract<HargaTarget, { status: "unreachable" }>["reason"],
  string
> = {
  knb: "KNB sudah melebihi HEA Vendor di peringkat ini",
  tied: "Dua Vendor di sekitar peringkat ini Seri, tidak ada celah di antaranya",
  zero: "Semua biaya Rp0, tidak ada yang dapat diubah",
  rounding: "Tidak ada nilai rupiah penuh yang menempatkan Vendor sendiri di peringkat ini",
};

/** The change of a reachable Harga Target: "−0,49%" when costs go down, "+1,20%" when up. */
export function targetChange(target: Extract<HargaTarget, { status: "reachable" }>) {
  return `${target.costs === "up" ? "+" : MINUS}${percent(target.offerChange.replace(/^-/, ""))}`;
}

/** "Yang menyesuaikan" of a typed TKDN, as its options name it. */
export const tkdnAdjustNames: Record<TkdnAdjust, string> = {
  total: "Biaya Total tetap",
  ...costNames,
};

/** What adjusted to a typed TKDN, as a phrase: "Biaya Luar Negeri menyesuaikan". */
export const tkdnAdjusting = (adjust: TkdnAdjust) =>
  adjust === "total" ? tkdnAdjustNames.total : `${tkdnAdjustNames[adjust]} menyesuaikan`;
