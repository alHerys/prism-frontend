import { Anchor } from "@phosphor-icons/react/dist/csr/Anchor";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import { Gear } from "@phosphor-icons/react/dist/csr/Gear";
import { HardHat } from "@phosphor-icons/react/dist/csr/HardHat";
import { ShieldCheck } from "@phosphor-icons/react/dist/csr/ShieldCheck";
import { Wrench } from "@phosphor-icons/react/dist/csr/Wrench";
import type { Icon } from "@phosphor-icons/react";
import "./function-accent.css";

/** Accent colour of a fungsi. Purely for recognition: it never carries a status. */
export type FunctionAccent = "orange" | "purple" | "blue" | "green" | "teal" | "rose" | "slate";

const known: [string, FunctionAccent, Icon][] = [
  ["maintenance", "orange", Wrench],
  ["pemeliharaan", "orange", Wrench],
  ["engineering", "purple", Gear],
  ["rekayasa", "purple", Gear],
  ["project", "blue", HardHat],
  ["proyek", "blue", HardHat],
  ["hsse", "green", ShieldCheck],
  ["marine", "teal", Anchor],
];
const spare: FunctionAccent[] = ["rose", "slate"];

/** Same fungsi, same colour and icon, on every page. Unknown fungsi get a stable spare colour. */
export function functionAccent(name: string): { accent: FunctionAccent; icon: Icon } {
  const lower = name.trim().toLocaleLowerCase("id-ID");
  const hit =
    known.find(([word]) => lower === word) ?? known.find(([word]) => lower.includes(word));
  if (hit) return { accent: hit[1], icon: hit[2] };
  let hash = 0;
  for (const character of lower) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return { accent: spare[hash % spare.length], icon: Folder };
}

/** Chip with the fungsi icon and name in its accent colour. */
export function FunctionChip({ name }: { name: string }) {
  const { accent, icon: FunctionIcon } = functionAccent(name);
  return (
    <span className="function-chip" data-accent={accent}>
      <FunctionIcon size={14} weight="bold" aria-hidden="true" />
      {name}
    </span>
  );
}
