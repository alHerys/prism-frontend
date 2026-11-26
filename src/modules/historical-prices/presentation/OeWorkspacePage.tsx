import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { EmptyState } from "../../../shared/ui/empty-state";
import { OeWorkspaceView } from "./OeWorkspaceView";
import { useHistoricalPricesData } from "./binding";
import { oeStatusOf } from "../domain/oe-workspace";
import { bankRoutes } from "./routes";
import { useOeWorkspace } from "./useOeWorkspace";
import "./bank.css";
import "./oe-workspace.css";

/**
 * The OE Workspace of the Pengadaan in the route; an uploaded OE cannot be opened here. A Draft
 * stays open while Selesaikan OE puts its file in as the OE Pengadaan.
 */
export function OeWorkspacePage() {
  const { procurementId = "" } = useParams();
  return <OeWorkspaceGate key={procurementId} procurementId={procurementId} />;
}

function OeWorkspaceGate({ procurementId }: { procurementId: string }) {
  const state = useHistoricalPricesData();
  const procurement = state.procurements.find((p) => p.id === procurementId);
  const status = oeStatusOf(procurementId, state.workspaceDrafts, state.documents);
  // Opened once, it stays open while Selesaikan OE puts its file in as the OE Pengadaan.
  const [opened] = useState(status !== "uploaded");
  if (!procurement || (status === "uploaded" && !opened))
    return (
      <main className="page bank-page oew-ws-closed" id="main-content" tabIndex={-1}>
        <Link className="bank-backlink" to={bankRoutes.workspace}>
          <ArrowLeft size={16} aria-hidden="true" /> Pilih Pengadaan
        </Link>
        <EmptyState
          headingLevel={1}
          title={procurement ? "OE Pengadaan ini sudah diunggah" : "Pengadaan tidak ditemukan"}
        />
      </main>
    );
  return <OeWorkspace procurementId={procurementId} />;
}

function OeWorkspace({ procurementId }: { procurementId: string }) {
  const model = useOeWorkspace(procurementId);
  return <OeWorkspaceView {...model} />;
}

export default OeWorkspacePage;
