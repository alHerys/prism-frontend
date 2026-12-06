import { useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import { errorMessage } from "../../../shared/kernel/error-message";
import { useToast } from "../../../shared/ui/toast-provider";
import {
  findWork,
  insertWork,
  newWork,
  oeStatusOf,
  oeWorkbook,
  removeWork,
  rowsUnder,
  slotBelow,
  slotNumber,
  updateWork,
  type OeNode,
  type OeRow,
  type OeSlot,
} from "../domain/oe-workspace";
import {
  acceptSimilar,
  aidKey,
  aidRequests,
  pricedOe,
  setTypedPrice,
  type UnitPrice,
  type UnitPriceAid,
} from "../domain/oe-workspace-prices";
import { useHistoricalPricesCommands, useHistoricalPricesData } from "./binding";
import { workspaceChoices } from "./oe-workspace-overview";
import { bankRoutes, workspaceOf } from "./routes";

/** A row being typed into the table: a new one at `slot`, or an existing one by `id`. */
export interface WorkEntry {
  kind: OeNode["kind"];
  description: string;
  quantity: string;
  unit: string;
  error: string;
}
export interface NewEntry extends WorkEntry {
  slot: OeSlot;
}
export interface EditEntry extends WorkEntry {
  id: string;
}

const EMPTY: readonly OeNode[] = [];
let sequence = 0;
const newId = () => `w${Date.now().toString(36)}${(sequence++).toString(36)}`;
const same = (a: readonly OeNode[], b: readonly OeNode[]) =>
  JSON.stringify(a) === JSON.stringify(b);
const lower = (text: string) => text.toLocaleLowerCase("id-ID");
const blank = (kind: OeNode["kind"], slot: OeSlot): NewEntry => ({
  kind: slot.parentId === null ? "group" : kind,
  slot,
  description: "",
  quantity: "",
  unit: "",
  error: "",
});

export function useOeWorkspace(procurementId: string) {
  const state = useHistoricalPricesData();
  const commands = useHistoricalPricesCommands();
  const toast = useToast();
  const navigate = useNavigate();
  const procurement = state.procurements.find((p) => p.id === procurementId);
  const draft = state.workspaceDrafts.find((d) => d.procurementId === procurementId);
  const status = oeStatusOf(procurementId, state.workspaceDrafts, state.documents);
  const choices = useMemo(
    () => workspaceChoices(state).filter((c) => c.status !== "uploaded"),
    [state],
  );
  const saved = draft?.tree ?? EMPTY;
  const [tree, setTree] = useState<readonly OeNode[]>(saved);
  // A saved Draft that changes, as the server's after a reload, shows here while nothing is
  // unsaved; changes not yet saved stay.
  const [base, setBase] = useState(saved);
  if (base !== saved) {
    setBase(saved);
    if (same(tree, base)) setTree(saved);
  }
  const [adding, setAdding] = useState<NewEntry | null>(null);
  const [editing, setEditing] = useState<EditEntry | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<
    { kind: "group"; id: string } | { kind: "discard" } | { kind: "finish" }
  >();
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const readOnly = status === "done" || finishing;
  const dirty = !same(tree, saved);
  /** Set right before a navigation that needs no unsaved-changes question. */
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const asked = useUnitPriceAids(tree);
  // A finished OE keeps the harga it was finished with, whatever Bank Data OE gives now, and its
  // own Items, now in Bank Data OE, are no acuan for it. Its Acuan Mirip can no longer be used.
  const finished = draft?.status === "done" ? draft.prices : undefined;
  const own = draft?.status === "done" ? draft.documentId : undefined;
  const aids = useMemo(
    () =>
      own
        ? new Map(
            [...asked].map(([key, aid]): [string, UnitPriceAid] => {
              const references = aid.references.filter((r) => r.documentId !== own);
              const kept = new Set(references.map((r) => r.id));
              const similarIds = aid.similarIds?.filter((id) => kept.has(id)) ?? [];
              return [key, { references, ...(similarIds.length ? { similarIds } : {}) }];
            }),
          )
        : asked,
    [asked, own],
  );
  const priced = useMemo(() => pricedOe(tree, aids, finished), [tree, aids, finished]);
  const rows = priced.rows;
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const q = lower(query.trim());
  const visible = useMemo(() => {
    const parentOf = new Map(rows.map((r) => [r.node.id, r.parentId]));
    const ancestors = (row: OeRow) => {
      const list: string[] = [];
      for (let p = row.parentId; p; p = parentOf.get(p) ?? null) list.push(p);
      return list;
    };
    if (!q) return rows.filter((r) => !ancestors(r).some((id) => collapsed.has(id)));
    const matching = rows.filter(
      (r) => lower(r.number).startsWith(q) || lower(r.node.description).includes(q),
    );
    // Kelompok above a match stay, so its number path reads.
    const keep = new Set(matching.flatMap((r) => [r.node.id, ...ancestors(r)]));
    return rows.filter((r) => keep.has(r.node.id));
  }, [rows, q, collapsed]);
  const groups = rows.filter((r) => r.node.kind === "group");
  const allOpen = !groups.some((g) => collapsed.has(g.node.id));

  /** Keeps the tree; the first work of a Pengadaan without OE starts its Draft right away. */
  const save = async (next: readonly OeNode[], announce: boolean) => {
    setBusy(true);
    try {
      await commands.saveWorkspaceDraft(procurementId, next);
      if (announce) toast("Draft tersimpan.");
      return true;
    } catch (e) {
      toast(errorMessage(e), true);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Opens the Induk of a new row and every Kelompok above it, and clears the search. */
  const reveal = (parentId: string | null) => {
    const open = new Set(collapsed);
    for (let id = parentId; id; id = rows.find((r) => r.node.id === id)?.parentId ?? null)
      open.delete(id);
    setCollapsed(open);
    setQuery("");
  };
  /** The save that starts the Draft is on its way; rows added meanwhile wait for Simpan draft. */
  const starting = useRef(false);
  const startAdding = (rowId: string | null, kind: OeNode["kind"]) => {
    if (readOnly) return;
    setEditing(null);
    const slot = rowId ? slotBelow(tree, rowId) : { parentId: null, index: tree.length };
    reveal(slot.parentId);
    setAdding(blank(kind, slot));
  };
  const commitAdding = async () => {
    if (!adding) return;
    let next: OeNode[];
    try {
      next = insertWork(tree, adding.slot, newWork(newId(), adding));
    } catch (e) {
      setAdding({ ...adding, error: errorMessage(e) });
      return;
    }
    setTree(next);
    setAdding(null);
    if (draft || starting.current) return;
    starting.current = true;
    await save(next, false);
    starting.current = false;
  };
  const startEditing = (id: string) => {
    const node = findWork(tree, id);
    if (!node || readOnly) return;
    setAdding(null);
    setEditing({
      id,
      kind: node.kind,
      description: node.description,
      quantity: (node.quantity ?? "").replace(".", ","),
      unit: node.unit ?? "",
      error: "",
    });
  };
  const commitEditing = () => {
    if (!editing) return;
    try {
      setTree(updateWork(tree, editing.id, editing));
      setEditing(null);
    } catch (e) {
      setEditing({ ...editing, error: errorMessage(e) });
    }
  };
  const remove = (id: string) => {
    const node = findWork(tree, id);
    if (!node) return;
    if (node.kind === "group" && node.children.length && confirm?.kind !== "group")
      return setConfirm({ kind: "group", id });
    setTree(removeWork(tree, id));
    setConfirm(undefined);
    if (editing?.id === id) setEditing(null);
  };
  const discard = async () => {
    setBusy(true);
    try {
      await commands.discardWorkspaceDraft(procurementId);
      leaving.current = true;
      toast("Draft OE dihapus.");
      navigate(bankRoutes.workspace);
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
      setConfirm(undefined);
    }
  };

  /** "Selesaikan OE" with the harga the table shows; it becomes the OE Pengadaan. */
  const finish = async () => {
    if (!procurement || finishing) return;
    setFinishing(true);
    try {
      const prices = Object.fromEntries(
        rows.filter((row) => row.node.kind === "item").map((row) => [row.node.id, row.price]),
      );
      await commands.finishOe({ procurement, tree, prices });
      toast("OE selesai dan menjadi OE Pengadaan.");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setFinishing(false);
      setConfirm(undefined);
    }
  };

  /** "Ekspor Excel" of the tree as shown, saved or not, with the harga satuan the table shows. */
  const exportExcel = async () => {
    if (!procurement || exporting) return;
    setExporting(true);
    try {
      const shown = new Map(rows.map((row) => [row.node.id, row.price]));
      await commands.exportOe(oeWorkbook(procurement, status, tree, (node) => shown.get(node.id)));
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setExporting(false);
    }
  };

  return {
    procurement,
    status,
    choices,
    readOnly,
    rows,
    visible,
    tree,
    units: state.units,
    query,
    setQuery,
    collapsed,
    toggle: (id: string) => {
      const next = new Set(collapsed);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setCollapsed(next);
    },
    allOpen,
    /** Item rows opened to show their harga satuan and Acuan harga. */
    opened,
    toggleItem: (id: string) => {
      const next = new Set(opened);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setOpened(next);
    },
    /** Types the harga satuan of an Item, or with nothing goes back to its Bantuan Estimasi. */
    setPrice: (id: string, price: UnitPrice | undefined) => {
      if (readOnly) return;
      setTree(setTypedPrice(tree, id, price));
    },
    /** "Pakai acuan mirip": the Item's Bantuan Estimasi uses its Acuan Mirip, kept with the Draft. */
    applySimilar: (id: string) => {
      if (readOnly) return;
      setTree(acceptSimilar(tree, id));
    },
    /** Total OE sementara and "x dari y item dihitung". */
    total: priced.total,
    pricedCount: priced.priced,
    itemCount: priced.items,
    toggleAll: () => setCollapsed(allOpen ? new Set(groups.map((g) => g.node.id)) : new Set()),
    adding,
    setAdding,
    addingNumber: adding ? slotNumber(tree, adding.slot) : "",
    /** Induk choices for a new row: the top or any Kelompok. */
    parents: groups,
    /** Posisi choices under the chosen Induk. */
    positions: adding
      ? [
          { index: 0, label: "Di awal" },
          ...rowsUnder(tree, adding.slot.parentId).map((node, i) => ({
            index: i + 1,
            label: `Setelah ${rows.find((r) => r.node.id === node.id)?.number ?? ""} · ${node.description}`,
          })),
        ]
      : [],
    startAdding,
    /** Moves the new row under another Induk, at its end; the top takes only a Kelompok. */
    setAddingParent: (parentId: string | null) => {
      if (!adding) return;
      reveal(parentId);
      setAdding({
        ...adding,
        kind: parentId === null ? "group" : adding.kind,
        slot: { parentId, index: rowsUnder(tree, parentId).length },
        error: "",
      });
    },
    commitAdding,
    editing,
    setEditing,
    startEditing,
    commitEditing,
    remove,
    confirm,
    setConfirm,
    dirty,
    busy,
    saveDraft: async () => {
      if (await save(tree, true)) setTree(tree);
    },
    discard,
    /** Every Item has a harga and nothing is under way. */
    canFinish:
      !readOnly &&
      !busy &&
      !adding &&
      !editing &&
      priced.items > 0 &&
      priced.priced === priced.items,
    finishing,
    finish,
    exporting,
    exportExcel,
    hasDraft: Boolean(draft),
    switchTo: (id: string) => navigate(workspaceOf(id)),
    blocker,
  };
}

/**
 * Bantuan Estimasi for every uraian and satuan of the tree, asked again when the tree's Items or
 * Bank Data OE change. Known ones stay shown while new ones come; one that fails shows no acuan.
 */
function useUnitPriceAids(tree: readonly OeNode[]): ReadonlyMap<string, UnitPriceAid> {
  const commands = useHistoricalPricesCommands();
  const { referenceCount, documents, historicalItems } = useHistoricalPricesData();
  // The toast changes with every toast shown; asking again for that is not wanted.
  const showToast = useToast();
  const toast = useRef(showToast);
  useEffect(() => {
    toast.current = showToast;
  });
  const [aids, setAids] = useState<ReadonlyMap<string, UnitPriceAid>>(new Map());
  const requests = useMemo(() => aidRequests(tree), [tree]);
  const asked = JSON.stringify(requests);
  useEffect(() => {
    let current = true;
    const wanted = JSON.parse(asked) as ReturnType<typeof aidRequests>;
    // Each uraian on its own, so one that fails leaves the others priced.
    void Promise.allSettled(wanted.map((r) => commands.unitPriceAids([r]))).then((settled) => {
      if (!current) return;
      if (settled.some((s) => s.status === "rejected"))
        toast.current("Harga acuan belum berhasil dimuat.", true);
      setAids((known) => {
        const next = new Map<string, UnitPriceAid>();
        settled.forEach((s, i) => {
          const key = aidKey(wanted[i]);
          // A failed one keeps what was known, or shows no acuan until asked again.
          const aid =
            s.status === "fulfilled" ? s.value[0] : (known.get(key) ?? { references: [] });
          next.set(key, aid);
        });
        return next;
      });
    });
    return () => {
      current = false;
    };
    // Bank Data OE may have changed whenever its references or documents do.
  }, [asked, commands, referenceCount, documents, historicalItems]);
  return aids;
}

export type OeWorkspaceModel = ReturnType<typeof useOeWorkspace>;
