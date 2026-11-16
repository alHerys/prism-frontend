import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Link } from "react-router";
import type { DocumentSummary } from "./view-models";

function DocumentDonut({ confirmed, review }: { confirmed: number; review: number }) {
  const total = confirmed + review;
  const size = 132;
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const share = total ? confirmed / total : 0;
  return (
    <svg
      className="dashboard-donut"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${total} dokumen: ${confirmed} terkonfirmasi, ${review} Draft`}
    >
      <circle
        className="dashboard-donut-review"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={stroke}
      />
      <circle
        className="dashboard-donut-confirmed"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={stroke}
        strokeDasharray={`${share * circumference} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="47%" textAnchor="middle" className="dashboard-donut-value">
        {total}
      </text>
      <text x="50%" y="63%" textAnchor="middle" className="dashboard-donut-label">
        dokumen
      </text>
    </svg>
  );
}

export function DashboardDocuments({ documents }: { documents: DocumentSummary }) {
  return (
    <section className="dashboard-panel" aria-labelledby="dashboard-documents-title">
      <div className="dashboard-section-head">
        <h2 id="dashboard-documents-title" className="dashboard-panel-title">
          Dokumen
        </h2>
        <Link to="/pengadaan" className="dashboard-more">
          Pengadaan <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="dashboard-documents">
        <DocumentDonut confirmed={documents.confirmed} review={documents.review} />
        <ul className="dashboard-legend">
          <li>
            <span className="dashboard-key" data-status="confirmed" aria-hidden="true" />
            Terkonfirmasi <b>{documents.confirmed}</b>
          </li>
          <li>
            <span className="dashboard-key" data-status="review" aria-hidden="true" />
            Draft <b>{documents.review}</b>
          </li>
        </ul>
      </div>
      <ul className="dashboard-kinds" aria-label="Terkonfirmasi per jenis dokumen">
        {documents.kinds.map((kind) => (
          <li key={kind.kind}>
            <span>{kind.label}</span>
            <span className="dashboard-bar" aria-hidden="true">
              <span style={{ width: `${kind.total ? (kind.confirmed / kind.total) * 100 : 0}%` }} />
            </span>
            <b>
              {kind.confirmed}/{kind.total}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}
