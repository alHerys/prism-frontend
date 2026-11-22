import type { ReviewModel } from "./models";
import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";

import { useDocumentsCommands, useDocumentsData } from "../binding";

import { toPercent, toRatio } from "../../../../shared/formatting/review-input";
import type { A5Field, A5Values, CostComponents, DocumentRecord } from "../../domain/models";
import { a5Keys } from "../../domain/models";
import type { PricePair } from "../../../price-deviation/domain/models";
import { useToast } from "../../../../shared/ui/toast-provider";
import { useUnsavedReview } from "../common/useUnsavedReview";
import { useUnconfirmedLeave } from "../common/useUnconfirmedLeave";
import { reviewExitState } from "../../domain/review";

export function useReview(): ReviewModel {
  const { id, documentId } = useParams();
  const service = useDocumentsCommands();
  const state = useDocumentsData();
  const d = state.documents.find((d) => d.id === documentId && d.procurementId === id);
  const navigate = useNavigate();
  const location = useLocation();
  const origin: unknown = location.state?.reviewReturnTo;
  // Accept only the evaluation page for this procurement, never an arbitrary URL.
  const evaluationPath = `/pengadaan/${id}`;
  const returnTo =
    typeof origin === "string" &&
    origin.split("?")[0] === evaluationPath &&
    ["hea", "harga"].includes(new URLSearchParams(origin.split("?")[1]).get("tab") ?? "")
      ? origin
      : undefined;
  const toast = useToast();
  const [showSource, setShowSource] = useState(true);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [leave, setLeave] = useState(false);
  const [focused, setFocused] = useState<string>("hpb");
  const [values, setValues] = useState<A5Values | undefined>(
    d?.reviewed
      ? {
          ...d.reviewed,
          // A figure extraction left blank stays blank for the Evaluator to type.
          tkdn_barang: d.reviewed.tkdn_barang ? toPercent(d.reviewed.tkdn_barang) : "",
          tkdn_jasa: d.reviewed.tkdn_jasa ? toPercent(d.reviewed.tkdn_jasa) : "",
        }
      : undefined,
  );
  // The revision the draft started from. A reload after another Akun saved does not move it, so
  // saving again keeps showing the conflict until the page is opened again.
  const [baseRevision, setBaseRevision] = useState(d?.revision);
  const [pairs, setPairs] = useState<PricePair[]>(() => structuredClone(d?.pairs || []));
  const [group, setGroup] = useState(d?.selectedGroup || "");
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState("");
  const [removalTarget, setRemovalTarget] = useState<DocumentRecord>();
  const [removalFailure, setRemovalFailure] = useState("");
  const unconfirmed = !!d && reviewExitState(d) !== "settled";
  const { blocker, release } = useUnsavedReview(dirty, { unconfirmed });
  const leavePage = () => {
    if (blocker.state === "blocked") blocker.proceed();
    else back();
  };
  const ratioValues = (v: A5Values) => ({
    ...v,
    tkdn_barang: toRatio(v.tkdn_barang),
    tkdn_jasa: toRatio(v.tkdn_jasa),
  });
  const upload = useUnconfirmedLeave({
    active: unconfirmed,
    blocker,
    release,
    // Typed figures stay with the draft, still waiting for confirmation. A saved review holds
    // all five figures, so an incomplete set is left out rather than keeping the Evaluator here.
    draft: async () => {
      if (!dirty || !values) return;
      if (a5Keys.some((key) => !values[key].trim()))
        return "Disimpan sebagai draf tanpa angka yang belum lengkap.";
      await service.saveDraft(opened(), ratioValues(values));
    },
    discard: () => service.discardUpload(opened()),
  });
  const p = state.procurements.find((p) => p.id === id)!;
  const vendor = state.vendors.find((v) => v.id === d?.vendorId);
  const source = service.availableSources().find((f) => f.id === d?.sourceId);
  const back = () => {
    return navigate(
      returnTo ??
        (d?.vendorId
          ? `/pengadaan/${id}?tab=ringkasan&vendor=${encodeURIComponent(d.vendorId)}`
          : `/pengadaan/${id}?tab=ringkasan`),
    );
  };
  function changeValue(key: A5Field, value: string) {
    setValues((v) => (v ? { ...v, [key]: value } : v));
    setDirty(true);
    setAck(false);
  }
  function changeCostComponents(table: CostComponents) {
    setValues((v) => (v ? { ...v, komponen_biaya: table } : v));
    setDirty(true);
    setAck(false);
  }
  const opened = () => ({ ...d!, revision: baseRevision ?? d!.revision });
  const saveInput = () => ({
    document: opened(),
    values: values ? ratioValues(values) : undefined,
    group,
    pairs,
  });
  async function save() {
    setFailure("");
    setBusy(true);
    try {
      const saved = await service.saveReview(saveInput());
      setBaseRevision(saved.revision);
      setDirty(false);
      toast(dirty ? "Perubahan disimpan." : "Data terkonfirmasi dan siap dievaluasi.");
      return true;
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Perubahan belum dapat disimpan.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function confirmDocument() {
    setFailure("");
    setBusy(true);
    try {
      const current = dirty ? await service.saveReview(saveInput()) : opened();
      setDirty(false);
      await service.confirmReview(current, ack);
      setConfirm(false);
      release();
      toast("Data terkonfirmasi dan siap dievaluasi.");
      // Let the unsaved-navigation guard observe the saved draft before leaving.
      setTimeout(back, 0);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Konfirmasi belum berhasil.");
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }
  function requestRemoval() {
    if (busy || !d || d.removedAt || d.supersededBy) return;
    setRemovalFailure("");
    setRemovalTarget(d);
  }
  function cancelRemoval() {
    if (!busy) setRemovalTarget(undefined);
  }
  async function removeDocument() {
    if (!removalTarget || busy) return;
    setBusy(true);
    setRemovalFailure("");
    try {
      await service.removeVendorDocument(
        removalTarget.procurementId,
        removalTarget.id,
        removalTarget.revision,
      );
      setDirty(false);
      setRemovalTarget(undefined);
      release();
      toast("Dokumen dihapus dari vendor.");
      setTimeout(back, 0);
    } catch (error) {
      setRemovalFailure(error instanceof Error ? error.message : "Dokumen belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }
  function editPair(index: number, key: "oe" | "offer" | "matched", value: string | boolean) {
    setPairs((old) => old.map((pair, i) => (i === index ? { ...pair, [key]: value } : pair)));
    setDirty(true);
    setAck(false);
  }
  return {
    busy,
    documentContext: { d, p, vendor, source, showSource, setShowSource },
    draft: {
      focused,
      setFocused,
      values,
      pairs,
      group,
      setGroup,
      dirty,
      setDirty,
      failure,
      changeValue,
      changeCostComponents,
      save,
      editPair,
    },
    confirmation: { ack, setAck, confirm, setConfirm, confirmDocument },
    removal: { removalTarget, removalFailure, requestRemoval, cancelRemoval, removeDocument },
    navigation: { leave, setLeave, blocker, leavePage, back, unconfirmed, upload },
  };
}
