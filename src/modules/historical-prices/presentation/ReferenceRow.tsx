import type { ReactNode } from "react";
import { money, roundedMoney as rupiah } from "../../../shared/formatting/display";
import { Badge } from "../../../shared/ui/badge";
import { normalize } from "../../../shared/kernel/validation";
import { referencePrice } from "../domain/estimate-aid";
import type { HistoricalItem } from "../domain/models";

/** The column heads of an Acuan harga table, its harga per the satuan asked for. */
export function ReferenceHead({ unit }: { unit: string }) {
  return (
    <thead>
      <tr>
        <th>Sumber</th>
        <th>Tahun</th>
        <th className="numeric">Volume</th>
        <th className="numeric">Material / {unit}</th>
        <th className="numeric">Jasa / {unit}</th>
        <th className="numeric">Total / {unit}</th>
      </tr>
    </thead>
  );
}

const price = (value: string | undefined) => (value === undefined ? "–" : rupiah(value));

/**
 * A Volume with the satuan the OE writes, grouped as Rupiah are: 1240.5 m² shows as 1.240,5 m².
 * Empty when the OE has no Volume.
 */
function volumeText({ volume, unit }: HistoricalItem) {
  if (volume === undefined) return "";
  const [whole, fraction] = normalize(volume).split(".");
  return `${money(whole).replace(/^Rp/, "")}${fraction ? `,${fraction}` : ""} ${unit}`;
}

/**
 * One reference of an Acuan harga table: the OE it comes from, the Kelompok above the Item when
 * there is one, the Item's uraian, marked "mirip" for an Acuan Mirip the price uses, and what
 * `children` add under it, then its year, Volume and harga.
 */
export function ReferenceRow({
  item,
  similar = false,
  children,
}: {
  item: HistoricalItem;
  similar?: boolean;
  children?: ReactNode;
}) {
  return (
    <tr>
      <td>
        <span className="bank-reference-source">
          <strong>{item.documentName}</strong>
          {item.group && <span className="bank-reference-group">{item.group}</span>}
          <span>
            {item.description}
            {similar && (
              <>
                {" "}
                <Badge tone="info">mirip</Badge>
              </>
            )}
          </span>
          {children}
        </span>
      </td>
      <td>{item.period}</td>
      <td className="numeric">{volumeText(item)}</td>
      <td className="numeric">{price(item.material)}</td>
      <td className="numeric">{price(item.service)}</td>
      <td className="numeric">
        <strong>{rupiah(referencePrice(item))}</strong>
      </td>
    </tr>
  );
}
