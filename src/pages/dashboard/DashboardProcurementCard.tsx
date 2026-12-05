import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Link } from "react-router";
import { FunctionChip, functionAccent } from "../../shared/ui/function-accent";
import { WorkStageSteps } from "../../shared/ui/work-stages";
import { workStageList } from "../../modules/procurement/application/stage";
import { vendorInitials } from "./dashboard-data";
import type { RecentProcurement } from "./view-models";

const shownVendors = 3;

function VendorAvatars({ vendors }: { vendors: readonly string[] }) {
  if (!vendors.length) return <span className="dashboard-avatars-empty">0 Vendor</span>;
  return (
    <span className="dashboard-avatars" role="img" aria-label={`${vendors.length} Vendor`}>
      {vendors.slice(0, shownVendors).map((name, index) => (
        <span key={`${name}-${index}`} className="dashboard-avatar" data-tone={index} title={name}>
          {vendorInitials(name)}
        </span>
      ))}
      {vendors.length > shownVendors && (
        <span className="dashboard-avatar" data-tone="more">
          +{vendors.length - shownVendors}
        </span>
      )}
    </span>
  );
}

/** Progress ring of the confirmed documents of one Pengadaan. */
function ConfirmedRing({ value, total }: { value: number; total: number }) {
  const size = 40;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const share = total ? value / total : 0;
  const done = total > 0 && value === total;
  return (
    <span
      className="dashboard-ring"
      data-done={done}
      role="img"
      aria-label={`${value} dari ${total} dokumen terkonfirmasi`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="dashboard-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
        />
        {value > 0 && (
          <circle
            className="dashboard-ring-value"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={stroke}
            strokeDasharray={`${share * circumference} ${circumference}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span className="dashboard-ring-text" aria-hidden="true">
        {done ? <Check size={14} weight="bold" /> : `${value}/${total}`}
      </span>
    </span>
  );
}

export function DashboardProcurementCard({ procurement }: { procurement: RecentProcurement }) {
  const { accent, icon: FunctionIcon } = functionAccent(procurement.functionName);
  return (
    <article className="dashboard-card" data-accent={accent}>
      <div className="dashboard-card-band function-tint">
        {procurement.functionName && <FunctionChip name={procurement.functionName} />}
        <FunctionIcon
          className="dashboard-card-mark"
          size={56}
          weight="duotone"
          aria-hidden="true"
        />
      </div>
      <div className="dashboard-card-body">
        <h3 className="dashboard-card-title">
          <Link className="dashboard-card-link" to={`/pengadaan/${procurement.id}`}>
            {procurement.name}
          </Link>
        </h3>
        <span className="dashboard-card-number">{procurement.number}</span>
        <div className="dashboard-card-meta">
          <VendorAvatars vendors={procurement.vendors} />
          <ConfirmedRing value={procurement.confirmed} total={procurement.documents} />
        </div>
      </div>
      <div className="dashboard-card-foot">
        <WorkStageSteps items={workStageList(procurement.stages)} compact />
        {procurement.review > 0 && (
          <span className="dashboard-review-badge">{procurement.review} Draft</span>
        )}
      </div>
    </article>
  );
}

export function DashboardAddCard() {
  return (
    <Link to="/pengadaan?baru=1" className="dashboard-add-card">
      <span className="dashboard-add-icon">
        <Plus size={26} weight="bold" aria-hidden="true" />
      </span>
      <strong>Tambah pengadaan</strong>
    </Link>
  );
}
