import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CalendarBlank } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { SquaresFour } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { ListBullets } from "@phosphor-icons/react/dist/csr/ListBullets";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XCircle } from "@phosphor-icons/react/dist/csr/XCircle";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import { DataTable } from "../../../shared/ui/data-table";
import { useWorkspaceTime } from "../../../shared/ui/workspace-time";
import { vendorRows } from "./vendor-rows";
import type { DocumentState, VendorDocument, VendorDraft, VendorRow } from "./vendor-rows";
import "./vendors.css";

export type { VendorDraft } from "./vendor-rows";

function vendorUrl(vendor: Vendor) {
  return `/pengadaan/${vendor.procurementId}?tab=dokumen&vendor=${encodeURIComponent(vendor.id)}`;
}

function VendorCard({ row }: { row: VendorRow }) {
  const { vendor } = row;
  const dateTime = useWorkspaceTime();
  return (
    <article className="procurement-vendor-card">
      <span className="procurement-vendor-symbol">
        <BuildingOffice size={25} aria-hidden="true" />
      </span>
      <h3>{vendor.name}</h3>
      <div className="vendor-added-date" aria-label="Tanggal ditambahkan">
        <CalendarBlank size={15} aria-hidden="true" />
        {vendor.createdAt ? (
          <time dateTime={vendor.createdAt}>{dateTime(vendor.createdAt)}</time>
        ) : (
          <span>Tidak tercatat</span>
        )}
      </div>
      <VendorDocumentChips row={row} />
      <Link
        className="btn procurement-vendor-link"
        to={vendorUrl(vendor)}
        aria-label={`${vendor.name} · Buka dokumen`}
      >
        Buka dokumen <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </article>
  );
}

const chipStates: Record<
  DocumentState,
  { tone: string; Icon: typeof CheckCircle; name: string; weight?: "fill" }
> = {
  confirmed: { tone: "success", Icon: CheckCircle, name: "buka dokumen, terkonfirmasi" },
  // Work waiting on the Evaluator: the amber warning of the Drive review.
  review: { tone: "warning", Icon: Warning, name: "buka dokumen, perlu diperiksa", weight: "fill" },
  failed: {
    tone: "error",
    Icon: WarningCircle,
    name: "buka dokumen, gagal dibaca",
    weight: "fill",
  },
  missing: { tone: "error", Icon: XCircle, name: "belum tersedia, unggah" },
};

/**
 * A chip opens its document, or the Drive review of a folder Draft; a missing document opens the
 * vendor's upload dialog.
 */
function DocumentChip({
  label,
  vendor,
  document,
}: {
  label: string;
  vendor: Vendor;
  document: VendorDocument;
}) {
  const { tone, Icon, name, weight } = chipStates[document.state];
  return (
    <Link
      className={`badge ${tone} vendor-document-chip`}
      to={
        document.to ??
        (document.documentId
          ? `/pengadaan/${vendor.procurementId}/review/${document.documentId}`
          : vendorUrl(vendor))
      }
      aria-label={`${label}: ${name}`}
    >
      <Icon size={14} weight={weight} aria-hidden="true" /> {label}
    </Link>
  );
}

function VendorDocumentChips({ row }: { row: VendorRow }) {
  return (
    <div className="vendor-document-chips">
      <DocumentChip label="Form A5" vendor={row.vendor} document={row.a5} />
      <DocumentChip label="Rincian Penawaran" vendor={row.vendor} document={row.offer} />
    </div>
  );
}

function VendorTable({ rows }: { rows: VendorRow[] }) {
  const dateTime = useWorkspaceTime();
  return (
    <div
      className="table-wrap vendor-list-table"
      role="region"
      aria-label="Daftar vendor"
      tabIndex={0}
    >
      <DataTable
        rows={rows}
        label="vendor"
        columns={[
          { label: "Nama Vendor", value: (row) => row.vendor.name },
          { label: "Tanggal Ditambahkan", value: (row) => row.vendor.createdAt },
          {
            label: "Dokumen",
            filter: (row) =>
              row.hasA5 && row.hasOffer
                ? "A5 & penawaran tersedia"
                : row.hasA5
                  ? "A5 tersedia"
                  : row.hasOffer
                    ? "Penawaran tersedia"
                    : "Belum ada dokumen",
          },
        ]}
      >
        {(row) => (
          <tr key={row.vendor.id} className="procurement-vendor-table-row">
            <td>
              <Link
                className="vendor-name-link"
                onKeyDown={(event) => {
                  if (event.key === " ") {
                    event.preventDefault();
                    event.currentTarget.click();
                  }
                }}
                to={vendorUrl(row.vendor)}
                aria-label={`${row.vendor.name} · Buka dokumen`}
              >
                {row.vendor.name}
              </Link>
            </td>
            <td>
              {row.vendor.createdAt ? (
                <time dateTime={row.vendor.createdAt}>{dateTime(row.vendor.createdAt)}</time>
              ) : (
                <span className="muted">Tidak tercatat</span>
              )}
            </td>
            <td>
              <div className="vendor-documents-cell">
                <VendorDocumentChips row={row} />
                <ArrowRight size={18} aria-hidden="true" />
              </div>
            </td>
          </tr>
        )}
      </DataTable>
    </div>
  );
}

export function VendorCollection({
  vendors,
  documents,
  drafts,
  heading,
  actions,
  empty,
}: {
  vendors: Vendor[];
  documents: readonly DocumentRecord[];
  /** Form A5 and Rincian Penawaran taken from a Folder Pengadaan and not finished yet. */
  drafts?: readonly VendorDraft[];
  heading?: { title: string; description: string };
  actions?: ReactNode;
  empty?: ReactNode;
}) {
  const [layout, setLayout] = useState<"grid" | "table">("grid");
  const rows = vendorRows(vendors, documents, drafts);
  return (
    <div className="vendor-collection">
      <div className="vendor-collection-header">
        {heading && (
          <div className="vendor-collection-heading">
            <h2>{heading.title}</h2>
            <p>{heading.description}</p>
          </div>
        )}
        <div className="vendor-collection-actions">
          {vendors.length > 0 && (
            <div className="vendor-layout-switch" role="group" aria-label="Tampilan daftar vendor">
              <button
                type="button"
                className="btn small"
                aria-pressed={layout === "grid"}
                onClick={() => setLayout("grid")}
              >
                <SquaresFour size={17} aria-hidden="true" />
                Petak
              </button>
              <button
                type="button"
                className="btn small"
                aria-pressed={layout === "table"}
                onClick={() => setLayout("table")}
              >
                <ListBullets size={17} aria-hidden="true" />
                Tabel
              </button>
            </div>
          )}
          {actions}
        </div>
      </div>
      {!rows.length ? (
        empty
      ) : layout === "grid" ? (
        <div className="procurement-vendor-grid">
          {rows.map((row) => (
            <VendorCard key={row.vendor.id} row={row} />
          ))}
        </div>
      ) : (
        <VendorTable rows={rows} />
      )}
    </div>
  );
}
