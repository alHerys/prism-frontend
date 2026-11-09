import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { BuildingOffice } from "@phosphor-icons/react/dist/csr/BuildingOffice";
import { Briefcase } from "@phosphor-icons/react/dist/csr/Briefcase";
import { CalendarBlank } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { Link } from "react-router";
import type { Procurement } from "../../modules/procurement/domain/models";
import "./work-header.css";

export interface ProcurementStage {
  value: string;
  label: string;
  detail: string;
  current: boolean;
}

export function ProcurementWorkHeader({
  procurement,
  vendorCount = 0,
  dateTime,
  stages = [],
  onStageChange,
}: {
  procurement?: Procurement;
  vendorCount?: number;
  dateTime?: (value: string) => string;
  stages?: ProcurementStage[];
  onStageChange?: (value: string) => void;
}) {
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
          <nav className="procurement-path" aria-label="Tahap pengadaan">
            {stages.map((stage, index) => (
              <button
                key={stage.value}
                className={stage.current ? "current" : ""}
                aria-current={stage.current ? "step" : undefined}
                onClick={() => onStageChange?.(stage.value)}
              >
                <span>{index + 1}</span>
                <div>
                  {stage.label}
                  <small>{stage.detail}</small>
                </div>
              </button>
            ))}
          </nav>
        </>
      )}
    </header>
  );
}
