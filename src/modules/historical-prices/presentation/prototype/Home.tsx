// PROTOTYPE — throwaway. Four structurally different Bank Data OE pages, each with its Pilih Pengadaan.
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Calculator as CalculatorIcon } from "@phosphor-icons/react/dist/csr/Calculator";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Table } from "@phosphor-icons/react/dist/csr/Table";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { shortFungsi } from "../../../../shared/kernel/fungsi";
import { FunctionChip } from "../../../../shared/ui/function-accent";
import { HeaderAction } from "../../../../shared/ui/header-action";
import { PageTabs } from "../../../../shared/ui/page-tabs";
import { Calculator } from "./Calculator";
import {
  REFERENCES,
  flatten,
  oeStatusLabel,
  oeStatusTone,
  rupiah,
  summary,
  type HistoricalDoc,
  type OeStatus,
  type ProtoProcurement,
} from "./data";

export interface HomeProps {
  procurements: ProtoProcurement[];
  docs: HistoricalDoc[];
  screen: string;
  tab: string;
  go: (params: Record<string, string | null>) => void;
  openWorkspace: (id: string) => void;
  openAddHistorical: () => void;
  openNewProcurement: () => void;
}

/* ---------------- Shared small parts ---------------- */

const stateLabel = {
  published: "Dipublikasikan",
  confirmed: "Terkonfirmasi",
  draft: "Draft",
} as const;

function HistoricalDocs({ docs, action }: { docs: HistoricalDoc[]; action?: React.ReactNode }) {
  const counts = { published: 0, confirmed: 0, draft: 0 };
  docs.forEach((d) => (counts[d.state] += 1));
  const open = docs.filter((d) => d.state !== "published");
  return (
    <section className="panel bank-library oe-docs" aria-labelledby="oe-docs-title">
      <div className="bank-panel-head oe-docs-head">
        <h2 id="oe-docs-title">Dokumen historis</h2>
        {action}
      </div>
      <dl className="bank-library-states">
        {(["published", "confirmed", "draft"] as const).map((s) => (
          <div key={s} data-state={s}>
            <dt>{stateLabel[s]}</dt>
            <dd>{counts[s]}</dd>
          </div>
        ))}
      </dl>
      <DraftList docs={open} />
    </section>
  );
}

function DraftList({ docs }: { docs: HistoricalDoc[] }) {
  return docs.length ? (
    <ul className="bank-library-open" aria-label="Draft">
      {docs.map((d) => (
        <li key={d.id}>
          <FileXls size={18} aria-hidden="true" />
          <span className="bank-library-text">
            <strong>{d.name}</strong>
            <span>
              {[d.functionName && shortFungsi(d.functionName), d.period]
                .filter(Boolean)
                .join(" · ") || "–"}
            </span>
          </span>
          <span className="bank-status-word" data-state={d.state}>
            {stateLabel[d.state]}
          </span>
          <button type="button" className="btn small">
            Lanjutkan <ArrowRight size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p className="bank-none">Tidak ada Draft</p>
  );
}

function StatusBadge({ status }: { status: OeStatus }) {
  return <span className={`badge ${oeStatusTone[status]}`}>{oeStatusLabel[status]}</span>;
}

const actionLabel: Record<OeStatus, string> = {
  none: "Buat OE",
  draft: "Lanjutkan",
  done: "Lihat OE",
  uploaded: "OE diunggah",
};

function OpenButton({
  p,
  onOpen,
  primary,
}: {
  p: ProtoProcurement;
  onOpen: () => void;
  primary?: boolean;
}) {
  if (p.status === "uploaded")
    return (
      <button type="button" className="btn small" disabled title="OE Pengadaan ini diunggah">
        <Lock size={14} aria-hidden="true" /> {actionLabel.uploaded}
      </button>
    );
  return (
    <button type="button" className={`btn small ${primary ? "primary" : ""}`} onClick={onOpen}>
      {actionLabel[p.status]}
    </button>
  );
}

function useSearch(procurements: ProtoProcurement[]) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase("id-ID");
  const items = q
    ? procurements.filter((p) =>
        [p.name, p.number, p.functionName].some((t) => t.toLocaleLowerCase("id-ID").includes(q)),
      )
    : procurements;
  const field = (
    <div className="search oe-search">
      <MagnifyingGlass aria-hidden="true" />
      <input
        data-workspace-search
        placeholder="Cari nama, nomor, atau Fungsi"
        aria-label="Cari Pengadaan"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
    </div>
  );
  return { items, field };
}

const oeTotals = (p: ProtoProcurement) => summary(flatten(p.tree));

/* ---------------- A: tool cards, then a separate Pilih Pengadaan screen ---------------- */

export function VariantA(props: HomeProps) {
  const { procurements, docs, screen, go, openWorkspace, openAddHistorical, openNewProcurement } =
    props;
  const { items, field } = useSearch(procurements);
  const add = (
    <HeaderAction>
      <button type="button" className="btn" onClick={openAddHistorical}>
        <Plus size={17} /> Tambah OE Historis
      </button>
    </HeaderAction>
  );
  if (screen === "kalkulator")
    return (
      <div className="page oe-page">
        <button type="button" className="oe-backlink" onClick={() => go({ layar: null })}>
          <ArrowLeft size={16} /> Bank Data OE
        </button>
        <Calculator />
      </div>
    );
  if (screen === "pilih")
    return (
      <div className="page oe-page">
        <button type="button" className="oe-backlink" onClick={() => go({ layar: null })}>
          <ArrowLeft size={16} /> Bank Data OE
        </button>
        <div className="oe-section-head">
          <h2>Pilih Pengadaan</h2>
          {field}
          <button type="button" className="btn" onClick={openNewProcurement}>
            <Plus size={16} /> Tambah pengadaan
          </button>
        </div>
        <div className="oe-card-grid">
          {items.map((p) => {
            const t = oeTotals(p);
            return (
              <article key={p.id} className="oe-pcard" data-locked={p.status === "uploaded"}>
                <div className="oe-pcard-top">
                  <FunctionChip name={p.functionName} />
                  <StatusBadge status={p.status} />
                </div>
                <h3>{p.name}</h3>
                <span className="muted">{p.number}</span>
                <div className="oe-pcard-foot">
                  <span className="oe-pcard-total">
                    {p.status === "draft" || p.status === "done" ? rupiah(t.total) : ""}
                  </span>
                  <OpenButton p={p} onOpen={() => openWorkspace(p.id)} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  const drafts = procurements.filter((p) => p.status === "draft").length;
  const done = procurements.filter((p) => p.status === "done").length;
  return (
    <div className="page oe-page">
      {add}
      <div className="oe-tools">
        <button type="button" className="oe-tool" onClick={() => go({ layar: "kalkulator" })}>
          <span className="oe-tool-icon" aria-hidden="true">
            <CalculatorIcon size={28} />
          </span>
          <strong>Kalkulator OE</strong>
          <span className="muted">{REFERENCES.length} Referensi Historis</span>
        </button>
        <button type="button" className="oe-tool" onClick={() => go({ layar: "pilih" })}>
          <span className="oe-tool-icon" aria-hidden="true">
            <Table size={28} />
          </span>
          <strong>OE Workspace</strong>
          <span className="muted">
            {drafts} draf · {done} selesai
          </span>
        </button>
      </div>
      <HistoricalDocs docs={docs} />
    </div>
  );
}

/* ---------------- B: tabs, Pilih Pengadaan as a table ---------------- */

export function VariantB(props: HomeProps) {
  const { procurements, docs, tab, go, openWorkspace, openAddHistorical, openNewProcurement } =
    props;
  const { items, field } = useSearch(procurements);
  const value = ["workspace", "kalkulator", "dokumen"].includes(tab) ? tab : "workspace";
  return (
    <div className="page oe-page">
      <HeaderAction>
        <button type="button" className="btn" onClick={openAddHistorical}>
          <Plus size={17} /> Tambah OE Historis
        </button>
      </HeaderAction>
      <PageTabs
        ariaLabel="Bank Data OE"
        value={value}
        onValueChange={(v) => go({ tab: v })}
        items={[
          { value: "workspace", label: "OE Workspace" },
          { value: "kalkulator", label: "Kalkulator OE" },
          { value: "dokumen", label: `Dokumen historis (${docs.length})` },
        ]}
      >
        {value === "workspace" && (
          <section className="panel oe-table-panel">
            <div className="oe-section-head">
              {field}
              <button type="button" className="btn" onClick={openNewProcurement}>
                <Plus size={16} /> Tambah pengadaan
              </button>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Pengadaan</th>
                    <th>Fungsi</th>
                    <th>Status OE</th>
                    <th className="numeric">Item dihitung</th>
                    <th className="numeric">Total OE</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => {
                    const t = oeTotals(p);
                    const has = p.status === "draft" || p.status === "done";
                    return (
                      <tr key={p.id} data-locked={p.status === "uploaded"} className="oe-trow">
                        <td>
                          <strong>{p.name}</strong>
                          <small className="muted">{p.number}</small>
                        </td>
                        <td>
                          <FunctionChip name={p.functionName} />
                        </td>
                        <td>
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="numeric">{has ? `${t.priced}/${t.items}` : "–"}</td>
                        <td className="numeric">{has ? rupiah(t.total) : "–"}</td>
                        <td className="numeric">
                          <OpenButton p={p} onOpen={() => openWorkspace(p.id)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {value === "kalkulator" && <Calculator />}
        {value === "dokumen" && <HistoricalDocs docs={docs} />}
      </PageTabs>
    </div>
  );
}

/* ---------------- C: Pengadaan grouped by OE status, tools in a side column ---------------- */

const groupsC: { status: OeStatus; title: string }[] = [
  { status: "draft", title: "Draft" },
  { status: "none", title: "Belum ada OE" },
  { status: "done", title: "Selesai" },
  { status: "uploaded", title: "Diunggah" },
];

export function VariantC(props: HomeProps) {
  const { procurements, docs, screen, go, openWorkspace, openAddHistorical, openNewProcurement } =
    props;
  const { items, field } = useSearch(procurements);
  if (screen === "kalkulator")
    return (
      <div className="page oe-page">
        <button type="button" className="oe-backlink" onClick={() => go({ layar: null })}>
          <ArrowLeft size={16} /> Bank Data OE
        </button>
        <Calculator />
      </div>
    );
  return (
    <div className="page oe-page oe-c-layout">
      <section className="panel oe-c-main" aria-labelledby="oe-c-ws">
        <div className="oe-section-head">
          <h2 id="oe-c-ws">
            <Table size={20} aria-hidden="true" /> OE Workspace
          </h2>
          {field}
          <button type="button" className="btn" onClick={openNewProcurement}>
            <Plus size={16} /> Tambah pengadaan
          </button>
        </div>
        {groupsC.map((g) => {
          const list = items.filter((p) => p.status === g.status);
          if (!list.length) return null;
          return (
            <div key={g.status} className="oe-c-group" data-status={g.status}>
              <h3>
                {g.title} <span className="muted">{list.length}</span>
              </h3>
              <ul>
                {list.map((p) => {
                  const t = oeTotals(p);
                  return (
                    <li key={p.id}>
                      <span className="oe-c-name">
                        <strong>{p.name}</strong>
                        <span className="muted">{p.number}</span>
                      </span>
                      <FunctionChip name={p.functionName} />
                      <span className="oe-c-meta">
                        {p.status === "draft" && `${t.priced}/${t.items} item · ${rupiah(t.total)}`}
                        {p.status === "done" && rupiah(t.total)}
                      </span>
                      <OpenButton
                        p={p}
                        onOpen={() => openWorkspace(p.id)}
                        primary={p.status === "draft"}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>
      <aside className="oe-c-side">
        <button
          type="button"
          className="oe-tool oe-tool-row"
          onClick={() => go({ layar: "kalkulator" })}
        >
          <span className="oe-tool-icon" aria-hidden="true">
            <CalculatorIcon size={22} />
          </span>
          <span>
            <strong>Kalkulator OE</strong>
            <span className="muted">{REFERENCES.length} Referensi Historis</span>
          </span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>
        <HistoricalDocs
          docs={docs}
          action={
            <button type="button" className="btn small" onClick={openAddHistorical}>
              <Plus size={14} /> Tambah OE Historis
            </button>
          }
        />
      </aside>
    </div>
  );
}

/* ---------------- D: summary cards, list with OE preview, Kalkulator in a drawer ---------------- */

export function VariantD(props: HomeProps) {
  const { procurements, docs, openWorkspace, openAddHistorical, openNewProcurement } = props;
  const { items, field } = useSearch(procurements);
  const [picked, setPicked] = useState<string | null>(null);
  const [calc, setCalc] = useState(false);
  const selected = items.find((p) => p.id === picked) ?? items[0];
  const counts = { published: 0, confirmed: 0, draft: 0 };
  docs.forEach((d) => (counts[d.state] += 1));
  const rows = selected ? flatten(selected.tree) : [];
  const t = summary(rows);
  return (
    <div className="page oe-page">
      <HeaderAction>
        <button type="button" className="btn" onClick={() => setCalc(true)}>
          <CalculatorIcon size={17} /> Kalkulator OE
        </button>
        <button type="button" className="btn" onClick={openAddHistorical}>
          <Plus size={17} /> Tambah OE Historis
        </button>
      </HeaderAction>
      <section className="oe-d-summary" aria-label="Dokumen historis">
        {(["published", "confirmed", "draft"] as const).map((s) => (
          <div key={s} className="oe-d-card">
            <span>{stateLabel[s]}</span>
            <strong>{counts[s]}</strong>
          </div>
        ))}
        <div className="oe-d-card">
          <span>Referensi Historis</span>
          <strong>{REFERENCES.length}</strong>
        </div>
      </section>
      {docs.some((d) => d.state !== "published") && (
        <section className="panel oe-d-drafts bank-library">
          <DraftList docs={docs.filter((d) => d.state !== "published")} />
        </section>
      )}
      <div className="oe-d-split">
        <section className="panel oe-d-list" aria-labelledby="oe-d-title">
          <div className="oe-section-head">
            <h2 id="oe-d-title">OE Workspace</h2>
            <button type="button" className="btn small" onClick={openNewProcurement}>
              <Plus size={14} /> Tambah pengadaan
            </button>
          </div>
          {field}
          <ul role="listbox" aria-label="Pengadaan">
            {items.map((p) => (
              <li
                key={p.id}
                role="option"
                aria-selected={p.id === selected?.id}
                tabIndex={0}
                onClick={() => setPicked(p.id)}
                onDoubleClick={() => p.status !== "uploaded" && openWorkspace(p.id)}
              >
                <span className="oe-c-name">
                  <strong>{p.name}</strong>
                  <span className="muted">
                    {p.number} · {shortFungsi(p.functionName)}
                  </span>
                </span>
                <StatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        </section>
        {selected && (
          <section className="panel oe-d-preview" aria-label="OE Pengadaan">
            <div className="oe-d-preview-head">
              <div>
                <h2>{selected.name}</h2>
                <span className="muted">{selected.number}</span>
              </div>
              <FunctionChip name={selected.functionName} />
              <StatusBadge status={selected.status} />
            </div>
            {selected.status === "uploaded" ? (
              <p className="oe-d-locked">
                <Lock size={18} aria-hidden="true" /> OE diunggah
              </p>
            ) : (
              <>
                {selected.status !== "none" && (
                  <dl className="oe-d-figures">
                    <div>
                      <dt>Total OE{selected.status === "draft" ? " sementara" : ""}</dt>
                      <dd>{rupiah(t.total)}</dd>
                    </div>
                    <div>
                      <dt>Item dihitung</dt>
                      <dd>
                        {t.priced} dari {t.items}
                      </dd>
                    </div>
                  </dl>
                )}
                {rows.filter((r) => r.depth === 0).length > 0 && (
                  <table className="table oe-d-groups">
                    <tbody>
                      {rows
                        .filter((r) => r.depth === 0)
                        .map((r) => (
                          <tr key={r.node.id}>
                            <td>
                              <span className="oe-num">{r.number}</span> {r.node.description}
                            </td>
                            <td className="numeric">{rupiah(r.total)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                <div className="oe-d-actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => openWorkspace(selected.id)}
                  >
                    {selected.status === "none"
                      ? "Buat OE"
                      : selected.status === "draft"
                        ? "Lanjutkan OE"
                        : "Lihat OE"}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
      {calc && (
        <aside className="oe-calc-drawer" aria-label="Kalkulator OE">
          <button
            type="button"
            className="icon-button oe-calc-drawer-close"
            aria-label="Tutup"
            onClick={() => setCalc(false)}
          >
            <X size={18} />
          </button>
          <Calculator compact />
        </aside>
      )}
    </div>
  );
}
