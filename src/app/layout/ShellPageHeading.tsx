import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { Briefcase } from "@phosphor-icons/react/dist/csr/Briefcase";
import { CalendarBlank } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { Link } from "react-router";
import type { Procurement } from "../../modules/procurement/domain/models";
export function ShellPageHeading({
  procurement,
  title,
  description,
  vendorCount,
  dateTime,
}: {
  procurement?: Procurement;
  title: string;
  description?: string;
  vendorCount: number;
  dateTime: (value: string) => string;
}) {
  return (
    <header className="shell-page-heading">
      <div className="shell-heading">
        {procurement && (
          <Link className="shell-back" to="/pengadaan">
            <CaretLeft size={13} /> Semua pengadaan
          </Link>
        )}
        <h1>{title}</h1>
        {procurement ? (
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
                <Briefcase size={17} aria-hidden="true" />
                <span>{procurement.functionName}</span>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Dibuat</dt>
              <dd>
                <CalendarBlank size={17} aria-hidden="true" />
                <span>
                  Dibuat{" "}
                  <time dateTime={procurement.createdAt}>{dateTime(procurement.createdAt)}</time>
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
        ) : (
          <p>{description}</p>
        )}
      </div>
      <div id="page-header-actions" />
    </header>
  );
}
