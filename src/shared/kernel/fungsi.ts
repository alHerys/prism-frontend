import { DomainError } from "./validation";

/** The Fungsi User of Pertamina Regional Kalimantan. Pertamina confirmed this list as fixed. */
export const FUNGSI = [
  "Region Manager Corporate Sales Kalimantan",
  "Retail Sales Kalimantan",
  "Supply & Distribution Kalimantan",
  "Aviation Kalimantan",
  "Sepinggan Group",
  "Distribution Reliability & Engineering Kalimantan",
  "HSSE Kalimantan",
  "Comm. & CSR Kalimantan",
  "Asset Operation Kalimantan",
  "Operational Risk Kalimantan",
  "Legal Counsel Kalimantan",
  "Human Capital Kalimantan",
  "Medical Kalimantan",
  "Finance Region Kalimantan",
  "IT Kalimantan",
] as const;

export type Fungsi = (typeof FUNGSI)[number];

const key = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");

/** The Fungsi whose name is exactly `text`, ignoring case and spacing. */
export function matchFungsi(text: string | undefined): Fungsi | undefined {
  if (!text) return undefined;
  const wanted = key(text);
  return FUNGSI.find((name) => key(name) === wanted);
}

export function requireFungsi(text: string): Fungsi {
  const fungsi = matchFungsi(text);
  if (!fungsi) throw new DomainError("REQUIRED", "Pilih Fungsi.");
  return fungsi;
}

/** Every Fungsi is in Kalimantan, so tight spots drop the region suffix. */
export function shortFungsi(name: string): string {
  return name.replace(/\s+(Region\s+)?Kalimantan$/i, "").trim() || name;
}
