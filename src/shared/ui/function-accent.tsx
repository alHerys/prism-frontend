import { AirplaneTilt } from "@phosphor-icons/react/dist/csr/AirplaneTilt";
import { Briefcase } from "@phosphor-icons/react/dist/csr/Briefcase";
import { Buildings } from "@phosphor-icons/react/dist/csr/Buildings";
import { Coins } from "@phosphor-icons/react/dist/csr/Coins";
import { Desktop } from "@phosphor-icons/react/dist/csr/Desktop";
import { FirstAid } from "@phosphor-icons/react/dist/csr/FirstAid";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import { Gauge } from "@phosphor-icons/react/dist/csr/Gauge";
import { Gear } from "@phosphor-icons/react/dist/csr/Gear";
import { Megaphone } from "@phosphor-icons/react/dist/csr/Megaphone";
import { Scales } from "@phosphor-icons/react/dist/csr/Scales";
import { ShieldCheck } from "@phosphor-icons/react/dist/csr/ShieldCheck";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { Truck } from "@phosphor-icons/react/dist/csr/Truck";
import { UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import { Wrench } from "@phosphor-icons/react/dist/csr/Wrench";
import type { Icon } from "@phosphor-icons/react";
import { matchFungsi, shortFungsi, type Fungsi } from "../kernel/fungsi";
import "./function-accent.css";

/** Accent colour of a Fungsi. Purely for recognition: it never carries a status. */
export type FunctionAccent = "orange" | "purple" | "blue" | "green" | "teal" | "rose" | "slate";

/** Every Fungsi has its own icon; there are fewer colours than Fungsi, so colours repeat. */
const accents: Record<Fungsi, [FunctionAccent, Icon]> = {
  "Region Manager Corporate Sales Kalimantan": ["blue", Briefcase],
  "Retail Sales Kalimantan": ["orange", Storefront],
  "Supply & Distribution Kalimantan": ["teal", Truck],
  "Aviation Kalimantan": ["purple", AirplaneTilt],
  "Sepinggan Group": ["rose", Buildings],
  "Distribution Reliability & Engineering Kalimantan": ["purple", Gear],
  "HSSE Kalimantan": ["green", ShieldCheck],
  "Comm. & CSR Kalimantan": ["rose", Megaphone],
  "Asset Operation Kalimantan": ["orange", Wrench],
  "Operational Risk Kalimantan": ["slate", Gauge],
  "Legal Counsel Kalimantan": ["slate", Scales],
  "Human Capital Kalimantan": ["teal", UsersThree],
  "Medical Kalimantan": ["green", FirstAid],
  "Finance Region Kalimantan": ["blue", Coins],
  "IT Kalimantan": ["blue", Desktop],
};

/** Same Fungsi, same colour and icon, on every page. A name outside the list stays neutral. */
export function functionAccent(name: string): { accent: FunctionAccent; icon: Icon } {
  const fungsi = matchFungsi(name);
  if (!fungsi) return { accent: "slate", icon: Folder };
  const [accent, icon] = accents[fungsi];
  return { accent, icon };
}

/** Chip with the Fungsi icon and short name in its accent colour; the full name is on hover. */
export function FunctionChip({ name }: { name: string }) {
  const { accent, icon: FunctionIcon } = functionAccent(name);
  return (
    <span className="function-chip" data-accent={accent} title={name}>
      <FunctionIcon size={14} weight="bold" aria-hidden="true" />
      <span className="function-chip-name">{shortFungsi(name)}</span>
    </span>
  );
}
