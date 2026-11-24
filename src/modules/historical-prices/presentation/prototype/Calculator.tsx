// PROTOTYPE — throwaway. Kalkulator OE: one view, after the reference picture, without method or median.
import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { Calculator as CalculatorIcon } from "@phosphor-icons/react/dist/csr/Calculator";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useState } from "react";
import { FunctionChip } from "../../../../shared/ui/function-accent";
import { UNITS, estimateUnitPrice, findReferences, rupiah } from "./data";

const start = { description: "Pengecatan tangki", unit: "m²", quantity: "10" };

export function Calculator({ compact = false }: { compact?: boolean }) {
  const [form, setForm] = useState(start);
  const [asked, setAsked] = useState(start);
  const refs = findReferences(asked.description, asked.unit);
  const price = estimateUnitPrice(refs);
  const quantity = Number(asked.quantity.replace(",", ".")) || 0;
  const unit = asked.unit;
  return (
    <section
      className={`panel oe-calc ${compact ? "compact" : ""}`}
      aria-labelledby="oe-calc-title"
    >
      <header className="oe-calc-head">
        <span className="oe-calc-icon" aria-hidden="true">
          <CalculatorIcon size={22} />
        </span>
        <h2 id="oe-calc-title">Kalkulator OE</h2>
        <button
          type="button"
          className="btn quiet"
          onClick={() => {
            const empty = { description: "", unit: "m²", quantity: "" };
            setForm(empty);
            setAsked(empty);
          }}
        >
          <ArrowCounterClockwise size={16} /> Reset
        </button>
      </header>
      <form
        className="oe-calc-form"
        onSubmit={(e) => {
          e.preventDefault();
          setAsked(form);
        }}
      >
        <label className="field oe-calc-desc">
          Uraian pekerjaan
          <span className="search">
            <MagnifyingGlass aria-hidden="true" />
            <input
              value={form.description}
              placeholder="Pengecatan tangki"
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </span>
        </label>
        <label className="field">
          Satuan
          <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Kuantitas
          <input
            inputMode="decimal"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
        </label>
        <button className="btn primary oe-calc-go">
          <CalculatorIcon size={16} /> Hitung estimasi
        </button>
      </form>
      {asked.description.trim() && (
        <div className="oe-calc-result">
          <div className="oe-calc-refs">
            <h3>Acuan harga</h3>
            {refs.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Sumber OE</th>
                      <th>Tahun</th>
                      <th>Fungsi</th>
                      <th className="numeric">Material / {unit}</th>
                      <th className="numeric">Jasa / {unit}</th>
                      <th className="numeric">Total / {unit}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.source}
                          <small className="muted">{r.description}</small>
                        </td>
                        <td>{r.year}</td>
                        <td>
                          <FunctionChip name={r.functionName} />
                        </td>
                        <td className="numeric">{rupiah(r.material)}</td>
                        <td className="numeric">{rupiah(r.service)}</td>
                        <td className="numeric">
                          <strong>{rupiah((r.material ?? 0) + (r.service ?? 0))}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">Tidak ada acuan harga</p>
            )}
          </div>
          <div className="oe-calc-out">
            <h3>Hasil estimasi</h3>
            <div className="oe-calc-unitprice">
              <span>Harga satuan acuan</span>
              <strong>{price ? `${rupiah(price.material + price.service)} / ${unit}` : "–"}</strong>
            </div>
            <dl className="oe-calc-lines">
              <div>
                <dt>Material / {unit}</dt>
                <dd>{rupiah(price?.material)}</dd>
              </div>
              <div>
                <dt>Jasa / {unit}</dt>
                <dd>{rupiah(price?.service)}</dd>
              </div>
            </dl>
            <div className="oe-calc-total">
              <div>
                <strong>Total estimasi</strong>
                <span className="muted">
                  {asked.quantity || 0} {unit} ×{" "}
                  {price ? rupiah(price.material + price.service) : "–"} / {unit}
                </span>
              </div>
              <strong className="oe-calc-big">
                {price ? rupiah((price.material + price.service) * quantity) : "–"}
              </strong>
            </div>
            <dl className="oe-calc-lines">
              <div>
                <dt>Total material</dt>
                <dd>{price ? rupiah(price.material * quantity) : "–"}</dd>
              </div>
              <div>
                <dt>Total jasa</dt>
                <dd>{price ? rupiah(price.service * quantity) : "–"}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
