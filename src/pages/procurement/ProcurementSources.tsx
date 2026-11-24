import { UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useId } from "react";
import type { ComponentType, ReactNode } from "react";
import { GoogleDriveMark } from "../../shared/ui/google-drive-mark";

export type DocumentSource = "drive" | "manual";

const tabs: {
  source: DocumentSource;
  label: string;
  Icon: ComponentType<{ size?: number; "aria-hidden"?: "true" }>;
}[] = [
  { source: "drive", label: "Link Google Drive", Icon: GoogleDriveMark },
  { source: "manual", label: "Unggah manual", Icon: UploadSimple },
];

/**
 * The two ways to fill a Pengadaan, as tabs. The tabs only choose how files come in; the documents
 * (`children`) stay visible below them whatever their source. The Drive panel stays mounted so a
 * checked folder survives switching; it is only hidden.
 */
export function ProcurementSources({
  source,
  onSource,
  drive,
  manual,
  children,
}: {
  source: DocumentSource;
  onSource: (source: DocumentSource) => void;
  drive: ReactNode;
  manual?: ReactNode;
  children?: ReactNode;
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
            aria-controls={(key === "drive" ? drive : manual) ? `${id}-${key}` : undefined}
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
      {tabs.map(({ source: key }) => {
        const content = key === "drive" ? drive : manual;
        return content ? (
          <div
            key={key}
            role="tabpanel"
            id={`${id}-${key}`}
            aria-labelledby={`${id}-${key}-tab`}
            className="procurement-source-panel"
            hidden={source !== key}
          >
            {content}
          </div>
        ) : null;
      })}
      {children}
    </div>
  );
}
