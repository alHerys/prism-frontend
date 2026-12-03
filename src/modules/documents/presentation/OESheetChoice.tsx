import { useState } from "react";
import type { PreparedSpreadsheet } from "../application/spreadsheet-ports";
import type { SpreadsheetRow, SpreadsheetSheet } from "../domain/spreadsheet";
import { Modal } from "../../../shared/ui/modal";
import { money } from "../../../shared/formatting/display";
import "./sheet-choice.css";

const PREVIEW_ROWS = 6;

const figure = (amount: SpreadsheetRow["material"] | undefined) =>
  amount?.state === "VALUE" && amount.value !== null ? money(amount.value) : "";

/** The TOTAL row as the workbook prints it; nothing is added up in the browser. */
function printedTotal(table: SpreadsheetSheet): string {
  const total = table.rows.find((row) => row.kind === "TOTAL");
  if (!total) return "";
  if (total.scope === "COMBINED") return figure(total.combined);
  return [figure(total.material), figure(total.services)].filter(Boolean).join(" · ");
}

function Preview({ table }: { table: SpreadsheetSheet }) {
  const rows = table.rows
    .filter((row) => row.kind === "CATEGORY" || row.kind === "ITEM")
    .slice(0, PREVIEW_ROWS);
  return (
    <table className="sheet-choice-preview" aria-label={`Pratinjau ${table.name}`}>
      <thead>
        <tr>
          <th scope="col">No.</th>
          <th scope="col">Uraian Pekerjaan</th>
          <th scope="col">Jumlah Material</th>
          <th scope="col">Jumlah Jasa</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} data-kind={row.kind}>
            <td>{row.number}</td>
            <td>{row.description}</td>
            {row.scope === "COMBINED" ? (
              <td colSpan={2}>{figure(row.combined)}</td>
            ) : (
              <>
                <td>{figure(row.material)}</td>
                <td>{figure(row.services)}</td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A workbook with several detail tables: the Evaluator picks one, the reader's choice first. */
export function OESheetChoice({
  choice,
  busy,
  onChoose,
  onCancel,
  label = "OE",
}: {
  label?: string;
  choice: PreparedSpreadsheet;
  busy: boolean;
  onChoose: (id: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [sheet, setSheet] = useState(choice.sheetId ?? "");
  const picked = choice.sheets.find((s) => s.id === sheet);
  return (
    <Modal
      className="sheet-choice"
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
      title="Pilih tabel rincian"
      description={`${choice.name} punya ${choice.sheets.length} tabel rincian.`}
    >
      <div className="sheet-choice-body">
        <div className="sheet-choice-options" role="radiogroup" aria-label="Tabel rincian">
          {choice.sheets.map((s) => {
            const items = s.table.rows.filter((row) => row.kind === "ITEM").length;
            const total = printedTotal(s.table);
            return (
              <label key={s.id} className="sheet-choice-option" data-checked={s.id === sheet}>
                <input
                  type="radio"
                  name="sheet-choice"
                  value={s.id}
                  checked={s.id === sheet}
                  disabled={busy}
                  onChange={() => setSheet(s.id)}
                />
                <span className="sheet-choice-text">
                  <strong>{s.name}</strong>
                  <span>
                    {items} Item Pekerjaan{total ? ` · ${total}` : ""}
                  </span>
                </span>
                {s.id === choice.sheetId && <span className="sheet-choice-tag">Dipilih PRISM</span>}
              </label>
            );
          })}
        </div>
        {picked && <Preview table={picked.table} />}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Batal
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !picked}
          onClick={() => picked && void onChoose(picked.id)}
        >
          {busy ? `Menyiapkan ${label}…` : `Gunakan tabel${picked ? ` ${picked.name}` : ""}`}
        </button>
      </div>
    </Modal>
  );
}
