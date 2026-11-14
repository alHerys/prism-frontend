import { useId } from "react";
import type { CostComponent, CostComponents, PrintedCostTotal } from "../../domain/models";
import { money } from "../../../../shared/formatting/display";
import "./cost-components.css";

const amount = (value: string) => money(value).replace(/^Rp/, "");

function Amounts({ line }: { line: PrintedCostTotal | CostComponent }) {
  return (
    <tr>
      <td>{amount(line.domestic)}</td>
      <td>{amount(line.foreign)}</td>
      <td>{amount(line.total)}</td>
    </tr>
  );
}

function Line({ label, line, kind }: { label: string; line: PrintedCostTotal; kind?: string }) {
  return (
    <tbody className={kind}>
      <tr className="cost-components-label">
        <th colSpan={3} scope="rowgroup">
          {label}
        </th>
      </tr>
      <Amounts line={line} />
    </tbody>
  );
}

function TotalOnly({ label, value, kind }: { label: string; value: string; kind?: string }) {
  return (
    <tbody className={kind}>
      <tr className="cost-components-label">
        <th colSpan={3} scope="rowgroup">
          {label}
        </th>
      </tr>
      <tr>
        <td className="cost-components-empty" />
        <td className="cost-components-empty" />
        <td>{amount(value)}</td>
      </tr>
    </tbody>
  );
}

function Section({
  title,
  lines,
  subtotal,
}: {
  title: string;
  lines: CostComponent[];
  subtotal: PrintedCostTotal;
}) {
  return (
    <>
      <tbody className="cost-components-section">
        <tr>
          <th colSpan={3} scope="rowgroup">
            {title}
          </th>
        </tr>
      </tbody>
      {lines.map((line, index) => (
        <Line key={index} label={line.name} line={line} />
      ))}
      <Line label="Sub jumlah" line={subtotal} kind="cost-components-subtotal" />
    </>
  );
}

/** The Komponen Biaya table as printed on Form A5, read-only. */
export function CostComponentsTable({ table, knb }: { table: CostComponents; knb: string }) {
  const heading = useId();
  return (
    <div className="cost-components">
      <h3 id={heading}>Komponen Biaya</h3>
      <div className="cost-components-scroll" role="region" aria-labelledby={heading} tabIndex={0}>
        <table aria-labelledby={heading}>
          <thead>
            <tr>
              <th scope="col">Biaya Dalam Negeri</th>
              <th scope="col">Biaya Luar Negeri</th>
              <th scope="col">Biaya Total</th>
            </tr>
          </thead>
          <Section title="Barang" lines={table.goods} subtotal={table.printed.goods} />
          <Section title="Jasa" lines={table.services} subtotal={table.printed.services} />
          <Line
            label="Jumlah barang dan jasa"
            line={table.printed.combined}
            kind="cost-components-sum"
          />
          <TotalOnly label="Komponen Bukan Biaya" value={knb} />
          <TotalOnly
            label="Jumlah Nilai Penawaran"
            value={table.printed.offerTotal}
            kind="cost-components-sum"
          />
        </table>
      </div>
    </div>
  );
}
