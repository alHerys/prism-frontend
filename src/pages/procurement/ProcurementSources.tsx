import { GoogleDriveLogo } from "@phosphor-icons/react/dist/csr/GoogleDriveLogo";
import { UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useId } from "react";
import type { ReactNode } from "react";

export type DocumentSource = "drive" | "manual";

const tabs: { source: DocumentSource; label: string; Icon: typeof GoogleDriveLogo }[] = [
  { source: "drive", label: "Link Google Drive", Icon: GoogleDriveLogo },
  { source: "manual", label: "Unggah manual", Icon: UploadSimple },
];

/**
 * The two ways to fill a Pengadaan, as tabs. Both panels stay mounted so a checked folder and the
 * unsaved state of the uploads survive switching; the other one is only hidden.
 */
export function ProcurementSources({
  source,
  onSource,
  drive,
  manual,
}: {
  source: DocumentSource;
  onSource: (source: DocumentSource) => void;
  drive: ReactNode;
  manual: ReactNode;
}) {
  const id = useId();
  return (
    <div className="procurement-sources">
      <div className="procurement-source-tabs" role="tablist" aria-label="Sumber dokumen">
        {tabs.map(({ source: key, label, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`${id}-${key}-tab`}
            aria-selected={source === key}
            aria-controls={`${id}-${key}`}
            tabIndex={source === key ? 0 : -1}
            onClick={() => onSource(key)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const other = key === "drive" ? "manual" : "drive";
              onSource(other);
              document.getElementById(`${id}-${other}-tab`)?.focus();
            }}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {tabs.map(({ source: key }) => (
        <div
          key={key}
          role="tabpanel"
          id={`${id}-${key}`}
          aria-labelledby={`${id}-${key}-tab`}
          className="procurement-source-panel"
          hidden={source !== key}
        >
          {key === "drive" ? drive : manual}
        </div>
      ))}
    </div>
  );
}
