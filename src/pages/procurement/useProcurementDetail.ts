import type { ProcurementDetailModel, WorkStageTab } from "./view-models";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import {
  useProcurementCommands,
  useProcurementData,
} from "../../modules/procurement/presentation/binding";
import { procurementWorkStages } from "../../modules/procurement/application/stage";
import { errorMessage } from "../../shared/kernel/error-message";
import { useToast } from "../../shared/ui/toast-provider";
import { useWorkspaceTime } from "../../shared/ui/workspace-time";
import { useWorkStageExtras } from "./useWorkStageExtras";
import { isWorkStageTab } from "./WorkStageRail";

/** Addresses from before the Tahap Kerja, kept so old links and bookmarks still arrive. */
const retiredTabs: Record<string, WorkStageTab> = { ringkasan: "dokumen" };

export function useProcurementDetail(): ProcurementDetailModel {
  const { id } = useParams();
  const service = useProcurementCommands();
  const state = useProcurementData();
  const extras = useWorkStageExtras();
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab") ?? "";
  // The old results tab named a Hasil Evaluasi HEA; that result now shows on HEA.
  const replacementTab =
    requestedTab === "riwayat" && params.has("hasil")
      ? "hea"
      : Object.hasOwn(retiredTabs, requestedTab)
        ? retiredTabs[requestedTab]
        : undefined;
  // Without a tab, or with one PRISM does not know, a Pengadaan opens on Dokumen.
  const tab: WorkStageTab =
    replacementTab ?? (isWorkStageTab(requestedTab) ? requestedTab : "dokumen");
  useEffect(() => {
    if (!replacementTab) return;
    const next = new URLSearchParams(params);
    next.set("tab", replacementTab);
    setParams(next, { replace: true });
  }, [replacementTab, params, setParams]);
  const p = state.procurements.find((p) => p.id === id);
  const toast = useToast();
  const dateTime = useWorkspaceTime();
  const [vendorOpen, setVendorOpen] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const docs = state.documents.filter((d) => d.procurementId === id);
  const vendors = state.vendors.filter((v) => v.procurementId === id);
  const events = state.events
    .filter((e) => e.procurementId === id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  async function addVendor(e: React.FormEvent) {
    e.preventDefault();
    try {
      await service.addVendor(p!.id, vendorName);
      setVendorOpen(false);
      setVendorName("");
      toast("Vendor berhasil ditambahkan.", false, "procurement");
    } catch (e) {
      toast(errorMessage(e), true);
    }
  }
  /** The address of a Tahap Kerja; the document source chosen on Dokumen stays. */
  const stageSearch = (next: WorkStageTab) => {
    const search = new URLSearchParams({ tab: next });
    const source = params.get("sumber");
    if (source) search.set("sumber", source);
    return `?${search}`;
  };
  return {
    id,
    tab,
    stageSearch,
    stages: p ? procurementWorkStages(state, p.id, extras) : undefined,
    p,
    vendorOpen,
    setVendorOpen,
    vendorName,
    setVendorName,
    docs,
    vendors,
    addVendor,
    dateTime,
    events,
  };
}
