import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Badge } from "../../../shared/ui/badge";
import { FunctionChip } from "../../../shared/ui/function-accent";
import type { OeStatus } from "../domain/oe-workspace";
import { useHistoricalPricesData } from "./binding";
import {
  oeStatusLabel,
  oeStatusTone,
  searchChoices,
  workspaceChoices,
} from "./oe-workspace-overview";
import { bankRoutes, workspaceOf } from "./routes";
import "./bank.css";
import "./oe-workspace.css";

const openLabel: Record<Exclude<OeStatus, "uploaded">, string> = {
  none: "Buat OE",
  draft: "Lanjutkan",
  done: "Lihat OE",
};

/** Pilih Pengadaan: every Pengadaan with its OE status; Tambah pengadaan is the page's to open. */
export function WorkspacePicker({ onAddProcurement }: { onAddProcurement: () => void }) {
  const state = useHistoricalPricesData();
  const [query, setQuery] = useState("");
  const choices = useMemo(() => workspaceChoices(state), [state]);
  const shown = searchChoices(choices, query);
  return (
    <div className="page bank-page">
      <Link className="bank-backlink" to={bankRoutes.home}>
        <ArrowLeft size={16} aria-hidden="true" /> Bank Data OE
      </Link>
      <div className="oew-pick-head">
        <h2>Pilih Pengadaan</h2>
        <span className="search oew-pick-search">
          <MagnifyingGlass aria-hidden="true" />
          <input
            data-workspace-search
            aria-label="Cari Pengadaan"
            placeholder="Cari nama atau nomor"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
      </div>
      <ul className="oew-pick-grid" aria-label="Pengadaan">
        {shown.map(({ procurement, status }) => (
          <li key={procurement.id} className="oew-pick-card" data-locked={status === "uploaded"}>
            <div className="oew-pick-card-top">
              <FunctionChip name={procurement.functionName} />
              <Badge tone={oeStatusTone[status]}>{oeStatusLabel[status]}</Badge>
            </div>
            <h3>{procurement.name}</h3>
            <span className="oew-pick-number">{procurement.number}</span>
            <div className="oew-pick-card-foot">
              {status === "uploaded" ? (
                <button type="button" className="btn small" disabled>
                  <Lock size={14} aria-hidden="true" /> OE diunggah
                </button>
              ) : (
                <Link
                  className="btn small"
                  to={workspaceOf(procurement.id)}
                  aria-label={`${openLabel[status]} ${procurement.name}`}
                >
                  {openLabel[status]}
                </Link>
              )}
            </div>
          </li>
        ))}
        <li className="oew-pick-add">
          <button type="button" onClick={onAddProcurement}>
            <span className="oew-pick-add-icon" aria-hidden="true">
              <Plus size={26} weight="bold" />
            </span>
            <strong>Tambah pengadaan</strong>
          </button>
        </li>
      </ul>
      {!shown.length && query.trim() && (
        <p role="status" className="bank-none">
          Tidak ada Pengadaan yang cocok.
        </p>
      )}
    </div>
  );
}
