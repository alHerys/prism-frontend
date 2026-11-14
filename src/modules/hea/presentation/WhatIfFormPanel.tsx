import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { pct } from "../../../shared/formatting/display";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type {
  WhatIfEntry,
  WhatIfResult,
  WhatIfVendor,
  WhatIfWorkspace,
} from "../application/what-if";
import type { CostAmounts, CostLine } from "../domain/what-if";
import { WhatIfPicker } from "./WhatIfPicker";
import { amount, percent, rupiahSign } from "./what-if-format";

/** A figure added up from parts that are all zero is locked: only its parts can change. */
function Cell({ value, sum, strong }: { value: string; sum?: boolean; strong?: boolean }) {
  const locked = sum && rupiahSign(value) === 0;
  const className = ["what-if-cell", strong && "is-strong", locked && "is-locked"]
    .filter(Boolean)
    .join(" ");
  return <td className={className}>{locked ? "–" : amount(value)}</td>;
}

/** The leaves (Biaya Dalam Negeri, Biaya Luar Negeri) of a line, then its Biaya Total. */
function Amounts({
  values,
  leaves,
  strong,
}: {
  values: CostAmounts;
  leaves: boolean;
  strong?: boolean;
}) {
  return (
    <>
      <Cell value={values.domestic} sum={!leaves} strong={strong} />
      <Cell value={values.foreign} sum={!leaves} strong={strong} />
      <Cell value={values.total} sum strong={strong} />
    </>
  );
}

function Group({
  label,
  lines,
  total,
  totalLabel,
}: {
  label: string;
  lines: CostLine[];
  total: CostAmounts;
  totalLabel: string;
}) {
  return (
    <>
      <tr className="what-if-group">
        <th scope="rowgroup" colSpan={4}>
          {label}
        </th>
      </tr>
      {lines.map((line, index) => (
        <tr key={`${index}-${line.name}`}>
          <th scope="row" className="what-if-indent">
            {line.name}
          </th>
          <Amounts values={line} leaves />
        </tr>
      ))}
      <tr className="what-if-subtotal">
        <th scope="row">{totalLabel}</th>
        <Amounts values={total} leaves={false} strong />
      </tr>
    </>
  );
}

function FormTable({ vendor }: { vendor: WhatIfVendor }) {
  const { form } = vendor;
  return (
    <table className="what-if-table-a5" aria-label={`Form A5 ${vendor.name}`}>
      <thead>
        <tr>
          <th scope="col">Komponen Biaya</th>
          <th scope="col">Biaya Dalam Negeri</th>
          <th scope="col">Biaya Luar Negeri</th>
          <th scope="col">Biaya Total</th>
        </tr>
      </thead>
      <tbody>
        {form.withoutComponents ? (
          <>
            <tr className="what-if-subtotal">
              <th scope="row">Barang (HPB)</th>
              <Amounts values={form.goodsTotal} leaves strong />
            </tr>
            <tr className="what-if-subtotal">
              <th scope="row">Jasa (HPJ)</th>
              <Amounts values={form.servicesTotal} leaves strong />
            </tr>
          </>
        ) : (
          <>
            <Group
              label="Barang"
              lines={form.goods}
              total={form.goodsTotal}
              totalLabel="Sub jumlah barang (HPB)"
            />
            <Group
              label="Jasa"
              lines={form.services}
              total={form.servicesTotal}
              totalLabel="Sub jumlah jasa (HPJ)"
            />
          </>
        )}
        <tr className="what-if-subtotal what-if-combined">
          <th scope="row">Jumlah barang dan jasa</th>
          <Amounts values={form.combined} leaves={false} strong />
        </tr>
        <tr>
          <th scope="row">Komponen Bukan Biaya (KNB)</th>
          <td className="what-if-cell is-void" />
          <td className="what-if-cell is-void" />
          <Cell value={form.knb} />
        </tr>
        <tr className="what-if-offer-total">
          <th scope="row">Jumlah Nilai Penawaran</th>
          <td className="what-if-cell is-void" />
          <td className="what-if-cell is-void" />
          <Cell value={form.offerTotal} strong />
        </tr>
      </tbody>
    </table>
  );
}

function TkdnCard({
  kind,
  now,
  was,
  threshold,
  preference,
}: {
  kind: "goods" | "services";
  now: WhatIfResult;
  was: WhatIfResult;
  threshold: string;
  preference: string;
}) {
  const word = kind === "goods" ? "barang" : "jasa";
  const reached = now.preference[kind];
  const flipped = reached !== was.preference[kind];
  return (
    <section className="what-if-tkdn" aria-label={`TKDN ${word}`}>
      <div className="what-if-tkdn-head">
        <h3>TKDN {kind === "goods" ? "Barang" : "Jasa"}</h3>
        {flipped ? (
          <span className={`what-if-status-chip ${reached ? "is-good" : "is-bad"}`}>
            Preferensi {word} {reached ? "didapat" : "hilang"}
          </span>
        ) : reached ? (
          <span className="what-if-status-chip is-good">
            <Check size={12} weight="bold" aria-hidden="true" /> ≥ {pct(threshold)}
          </span>
        ) : (
          <span className="what-if-status-chip is-warn">&lt; {pct(threshold)}</span>
        )}
      </div>
      <strong className="what-if-tkdn-value">{percent(now.tkdn[kind])}</strong>
      <span className="what-if-tkdn-was">Titik Awal {percent(was.tkdn[kind])}</span>
      <span className="what-if-tkdn-rule">
        Ambang {pct(threshold)} · Preferensi {pct(preference)}
      </span>
    </section>
  );
}

export function WhatIfFormPanel({
  workspace,
  vendor,
  entries,
  onProcurement,
  onVendor,
}: {
  workspace: WhatIfWorkspace;
  vendor: WhatIfVendor;
  entries: readonly WhatIfEntry[];
  onProcurement: (procurementId: string) => void;
  onVendor: (vendorId: string) => void;
}) {
  const timeParts = useWorkspaceTimeParts();
  const titikAwal = timeParts(workspace.titikAwal.createdAt);
  const was = workspace.titikAwal.results.find((row) => row.vendorId === vendor.id)!;
  const now = workspace.results.find((row) => row.vendorId === vendor.id)!;
  return (
    <aside className="what-if-form" aria-label="Form A5">
      <h2 className="what-if-form-title">Form A5</h2>
      <div className="what-if-field">
        <span className="what-if-field-label">Pengadaan</span>
        <WhatIfPicker
          label="Pilih Pengadaan"
          searchLabel="Cari Pengadaan"
          value={workspace.procurementId}
          onChange={onProcurement}
          items={entries.map(({ procurement, status }) => ({
            value: procurement.id,
            label: `${procurement.name} · ${procurement.number}`,
            note: status === "none" ? "Belum ada Hasil Evaluasi HEA" : undefined,
            disabled: status !== "ready",
          }))}
        />
      </div>
      <div className="what-if-field">
        <span className="what-if-field-label">Titik Awal</span>
        <div className="what-if-readonly">
          <ClockCounterClockwise size={18} aria-hidden="true" />
          <span>
            <strong>
              {titikAwal.date}, {titikAwal.time}
            </strong>
            <small>Hasil Evaluasi HEA</small>
          </span>
        </div>
      </div>
      <div className="what-if-field">
        <span className="what-if-field-label">Vendor</span>
        <WhatIfPicker
          label="Pilih Vendor"
          searchLabel="Cari Vendor"
          value={vendor.id}
          onChange={onVendor}
          items={workspace.titikAwal.results.map((row) => ({
            value: row.vendorId,
            label: row.vendorName,
          }))}
        />
      </div>
      {vendor.form.withoutComponents && (
        <span className="what-if-status what-if-flag">Tanpa Komponen Biaya</span>
      )}
      <FormTable vendor={vendor} />
      <div className="what-if-tkdn-row">
        <TkdnCard
          kind="goods"
          now={now}
          was={was}
          threshold={workspace.thresholds.goods}
          preference={workspace.preferences.goods}
        />
        <TkdnCard
          kind="services"
          now={now}
          was={was}
          threshold={workspace.thresholds.services}
          preference={workspace.preferences.services}
        />
      </div>
    </aside>
  );
}
