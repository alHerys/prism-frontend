import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { CalendarBlank } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { Package } from "@phosphor-icons/react/dist/csr/Package";
import { Link } from "react-router";
import type { Procurement } from "../../modules/procurement/domain/models";
import { functionAccent } from "../../shared/ui/function-accent";
import "./work-header.css";

export function ProcurementWorkHeader({
  procurement,
  vendorCount = 0,
  dateTime,
}: {
  procurement?: Procurement;
  vendorCount?: number;
  dateTime?: (value: string) => string;
}) {
  const FunctionIcon = functionAccent(procurement?.functionName ?? "").icon;
  return (
    <header className="work-header">
      <Link className="work-back" to="/pengadaan">
        <ArrowLeft size={16} aria-hidden="true" /> Semua pengadaan
      </Link>
      {procurement && (
        <>
          <h1>{procurement.name}</h1>
          <dl className="procurement-heading-meta">
            <div>
              <dt className="sr-only">Kode pengadaan</dt>
              <dd>
                <Hash size={17} aria-hidden="true" />
                <span>{procurement.number}</span>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Fungsi</dt>
              <dd>
                <FunctionIcon size={17} aria-hidden="true" />
                <span>{procurement.functionName}</span>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Kategori Pengadaan</dt>
              <dd>
                <Package size={17} aria-hidden="true" />
                <span>{procurement.category}</span>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Dibuat</dt>
              <dd>
                <CalendarBlank size={17} aria-hidden="true" />
                <span>
                  Dibuat{" "}
                  <time dateTime={procurement.createdAt}>{dateTime?.(procurement.createdAt)}</time>
                </span>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Vendor</dt>
              <dd>
                <BuildingOffice size={17} aria-hidden="true" />
                <span>{vendorCount} vendor</span>
              </dd>
            </div>
          </dl>
        </>
      )}
    </header>
  );
}
