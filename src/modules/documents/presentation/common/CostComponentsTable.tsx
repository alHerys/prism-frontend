import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useId, useState } from "react";
import type { CostComponent, CostComponents, PrintedCostTotal } from "../../domain/models";
import type { CostReconciliation } from "../../domain/cost-components";
import { money } from "../../../../shared/formatting/display";
import { normalize } from "../../../../shared/kernel/validation";
import { CurrencyInput, formatAmount } from "../../../../shared/ui/currency-input";
import { computedCostTotals, isAmount } from "./cost-totals";
import "./cost-components.css";

type Section = "goods" | "services";
type Editable = "domestic" | "foreign";
const editableLabels: Record<Editable, string> = {
  domestic: "Biaya Dalam Negeri",
  foreign: "Biaya Luar Negeri",
};

const amount = (value: string | undefined) =>
  value === undefined ? "–" : money(value).replace(/^Rp/, "");

function Amounts({ line }: { line?: PrintedCostTotal }) {
  return (
    <tr>
      <td>{amount(line?.domestic)}</td>
      <td>{amount(line?.foreign)}</td>
      <td>{amount(line?.total)}</td>
    </tr>
  );
}

function Label({ label }: { label: string }) {
  return (
    <tr className="cost-components-label">
      <th colSpan={3} scope="rowgroup">
        {label}
      </th>
    </tr>
  );
}

function Line({ label, line, kind }: { label: string; line?: PrintedCostTotal; kind?: string }) {
  return (
    <tbody className={kind}>
      <Label label={label} />
      <Amounts line={line} />
    </tbody>
  );
}

function EditableLine({
  line,
  extracted,
  total,
  onChange,
}: {
  line: CostComponent;
  extracted: CostComponent | undefined;
  total: string | undefined;
  onChange: (key: Editable, value: string) => void;
}) {
  const corrected = (key: Editable) =>
    !!extracted && normalize(line[key]) !== normalize(extracted[key]);
  return (
    <tbody>
      <Label label={line.name} />
      <tr>
        {(["domestic", "foreign"] as const).map((key) => (
          <td
            key={key}
            className={`cost-components-input${corrected(key) ? " cost-components-corrected" : ""}`}
          >
            {/* The hidden copy of the amount sizes the column to its digits. */}
            <div className="cost-components-field" data-value={formatAmount(line[key])}>
              <CurrencyInput
                unit=""
                aria-label={`${editableLabels[key]} ${line.name}`}
                aria-invalid={!isAmount(line[key])}
                value={line[key]}
                onValueChange={(value) => onChange(key, value)}
              />
            </div>
            {corrected(key) && <span className="sr-only">Dikoreksi</span>}
          </td>
        ))}
        <td>{amount(total)}</td>
      </tr>
    </tbody>
  );
}

function TotalOnly({ label, value, kind }: { label: string; value?: string; kind?: string }) {
  return (
    <tbody className={kind}>
      <Label label={label} />
      <tr>
        <td className="cost-components-empty" />
        <td className="cost-components-empty" />
        <td>{amount(value)}</td>
      </tr>
    </tbody>
  );
}

function SectionRows({
  title,
  section,
  table,
  extracted,
  computed,
  onChange,
}: {
  title: string;
  section: Section;
  table: CostComponents;
  extracted: CostComponents | undefined;
  computed: CostReconciliation | undefined;
  onChange: (table: CostComponents) => void;
}) {
  const change = (index: number, key: Editable, value: string) =>
    onChange({
      ...table,
      [section]: table[section].map((line, i) => (i === index ? { ...line, [key]: value } : line)),
    });
  return (
    <>
      <tbody className="cost-components-section">
        <tr>
          <th colSpan={3} scope="rowgroup">
            {title}
          </th>
        </tr>
      </tbody>
      {table[section].map((line, index) => (
        <EditableLine
          key={index}
          line={line}
          extracted={extracted?.[section][index]}
          total={computed?.lineTotals[section][index]}
          onChange={(key, value) => change(index, key, value)}
        />
      ))}
      <Line label="Sub jumlah" line={computed?.totals[section]} kind="cost-components-subtotal" />
    </>
  );
}

/**
 * The Komponen Biaya table of Form A5. Biaya Dalam Negeri and Biaya Luar Negeri are corrected
 * here; every total is computed from them and KNB. Closed it shows only Jumlah Nilai Penawaran.
 */
export function CostComponentsTable({
  table,
  extracted,
  knb,
  onChange,
}: {
  table: CostComponents;
  /** The table as extracted, to mark corrected figures. */
  extracted: CostComponents | undefined;
  knb: string;
  onChange: (table: CostComponents) => void;
}) {
  const body = useId();
  const [open, setOpen] = useState(false);
  const knbValid = isAmount(knb);
  const computed = computedCostTotals(table, knbValid ? knb : "0");
  const sections = { table, extracted, computed, onChange };
  const lines = (["goods", "services"] as const).flatMap((section) =>
    table[section].map((line, index) => [line, extracted?.[section][index]] as const),
  );
  const corrected = lines.some(
    ([line, source]) =>
      !!source &&
      (normalize(line.domestic) !== normalize(source.domestic) ||
        normalize(line.foreign) !== normalize(source.foreign)),
  );
  const offerTotal = knbValid ? computed?.totals.offerTotal : undefined;
  return (
    <div className="cost-components" data-open={open}>
      <h3>
        <button
          type="button"
          className="cost-components-toggle"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpen((value) => !value)}
        >
          <CaretDown size={14} aria-hidden="true" />
          Komponen Biaya
          {corrected && <span className="badge info cost-components-badge">Dikoreksi</span>}
          <span className="cost-components-summary">
            <small>Jumlah Nilai Penawaran</small>
            {offerTotal === undefined ? "–" : money(offerTotal)}
          </span>
        </button>
      </h3>
      <div
        id={body}
        className="cost-components-scroll"
        role="region"
        aria-label="Komponen Biaya"
        tabIndex={0}
        hidden={!open}
      >
        <table aria-label="Komponen Biaya">
          <thead>
            <tr>
              <th scope="col">Biaya Dalam Negeri</th>
              <th scope="col">Biaya Luar Negeri</th>
              <th scope="col">Biaya Total</th>
            </tr>
          </thead>
          <SectionRows title="Barang" section="goods" {...sections} />
          <SectionRows title="Jasa" section="services" {...sections} />
          <Line
            label="Jumlah barang dan jasa"
            line={computed?.totals.combined}
            kind="cost-components-sum"
          />
          <TotalOnly label="Komponen Bukan Biaya" value={knbValid ? knb : undefined} />
          <TotalOnly
            label="Jumlah Nilai Penawaran"
            value={knbValid ? computed?.totals.offerTotal : undefined}
            kind="cost-components-sum"
          />
        </table>
      </div>
    </div>
  );
}
