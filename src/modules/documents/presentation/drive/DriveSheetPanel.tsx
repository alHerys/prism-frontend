import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useEffect, useRef } from "react";
import { Button } from "../../../../shared/ui/button";
import { LoadingState } from "../../../../shared/ui/loading-state";
import { SelectField } from "../../../../shared/ui/select-field";
import type { OfferVendor } from "../../application/drive-batch-commands";
import type { DriveItemStatus, DriveSheetItem } from "../../domain/drive-batch";
import { WorkTree } from "../spreadsheet/WorkTree";
import "../owner-estimate/owner-estimate-review.css";

/** An OE or Rincian Penawaran as an uraian pekerjaan tree, on the table chosen. */
export function DriveSheetPanel({
  item,
  status,
  vendor,
  onOpen,
  onChooseSheet,
  onNameVendor,
  onConfirm,
}: {
  item: DriveSheetItem;
  status: DriveItemStatus;
  vendor?: OfferVendor;
  onOpen: () => void;
  onChooseSheet: (sheetId: string) => void;
  onNameVendor: (name: string) => void;
  /** "Konfirmasi": saves the table shown and confirms it. */
  onConfirm: () => void;
}) {
  const open = useRef(onOpen);
  open.current = onOpen;
  // Opening the panel reads the tables; the batch keeps them once read. One that could not be
  // read waits for Coba lagi.
  const failed = useRef(status === "gagal");
  useEffect(() => {
    if (!failed.current) open.current();
  }, []);
  const sheets = item.workbook?.sheets ?? [];
  const sheet = sheets.find((entry) => entry.id === item.sheetId);
  // The table is fixed once it is saved.
  const fixed = item.phase === "confirmed" || Boolean(item.saving || item.document);
  const naming = vendor?.kind === "NEW" && !fixed;
  return (
    <section className="drive-sheet" aria-label={item.file.name}>
      <div className="drive-sheet-bar">
        {vendor &&
          (naming ? (
            <div className="drive-sheet-field">
              <label htmlFor="drive-offer-vendor">Nama Vendor</label>
              <input
                id="drive-offer-vendor"
                value={vendor.name}
                maxLength={200}
                onChange={(event) => onNameVendor(event.target.value)}
              />
            </div>
          ) : (
            <h2 className="drive-sheet-vendor">{vendor.name}</h2>
          ))}
        {sheets.length > 0 && (
          <div className="drive-sheet-field">
            <label htmlFor="drive-sheet-choice">Sheet</label>
            <SelectField
              id="drive-sheet-choice"
              ariaLabel="Sheet"
              items={sheets.map((entry) => ({ label: entry.name, value: entry.id }))}
              value={item.sheetId ?? ""}
              disabled={fixed || sheets.length < 2}
              onValueChange={onChooseSheet}
            />
          </div>
        )}
        {status === "terkonfirmasi" ? (
          <span className="drive-sheet-done">
            <CheckCircle size={18} weight="fill" aria-hidden="true" />
            Terkonfirmasi
          </span>
        ) : (
          status === "periksa" &&
          sheet && (
            <Button
              variant="primary"
              className="drive-sheet-confirm"
              disabled={Boolean(item.saving) || (naming && !vendor?.name.trim())}
              onClick={onConfirm}
            >
              {item.saving ? "Menyimpan…" : "Konfirmasi"}
            </Button>
          )
        )}
      </div>
      {item.error &&
        (status === "gagal" ? (
          <div className="drive-banner" role="alert">
            <WarningCircle size={20} weight="fill" aria-hidden="true" />
            <span>{item.error}</span>
            <Button className="small" onClick={onOpen}>
              Coba lagi
            </Button>
          </div>
        ) : (
          <p className="alert error" role="alert">
            {item.error}
          </p>
        ))}
      {item.reading && <LoadingState label="Membaca berkas…" />}
      {sheet && sheet.warnings.length > 0 && (
        <div className="oe-source-warning">
          {sheet.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}
      {sheet && <WorkTree sheet={sheet} />}
    </section>
  );
}
