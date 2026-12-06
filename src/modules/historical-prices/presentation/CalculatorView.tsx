import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Calculator } from "@phosphor-icons/react/dist/csr/Calculator";
import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useEffect, useRef, type RefObject } from "react";
import { Link } from "react-router";
import { roundedMoney as rupiah } from "../../../shared/formatting/display";
import { Field } from "../../../shared/ui/field";
import { SelectField } from "../../../shared/ui/select-field";
import { priceRange } from "../domain/estimate-aid";
import type { Estimate } from "../domain/models";
import "./bank.css";
import { ReferenceHead, ReferenceRow } from "./ReferenceRow";
import { bankRoutes } from "./routes";
import type { CalculatorModel, CalculatorReference } from "./useCalculator";

/** A quantity as Indonesians write it: 2.5 becomes 2,5. */
const amount = (value: string) => value.replace(".", ",");

export function CalculatorView(model: CalculatorModel) {
  const { estimate, references, noMatch, error, similarCandidates, similarUnavailable } = model;
  // "Pakai acuan mirip" goes away once pressed, so the keyboard goes on from the Acuan harga of
  // the result it gives. The next result decides, whatever it is, so a failed Pakai moves nothing.
  const referencesHeading = useRef<HTMLHeadingElement>(null);
  const focusReferences = useRef(false);
  useEffect(() => {
    if (!focusReferences.current) return;
    focusReferences.current = false;
    if (estimate?.similarIds?.length) referencesHeading.current?.focus();
  }, [estimate]);
  return (
    <div className="page bank-page">
      <Link className="bank-backlink" to={bankRoutes.home}>
        <ArrowLeft size={16} aria-hidden="true" /> Bank Data OE
      </Link>
      <section className="panel bank-calculator" aria-labelledby="bank-calculator-title">
        <header className="bank-calculator-head">
          <h2 id="bank-calculator-title">
            <Calculator size={22} aria-hidden="true" /> Kalkulator OE
          </h2>
          <button type="button" className="btn quiet" onClick={model.reset}>
            <ArrowCounterClockwise size={16} aria-hidden="true" /> Reset
          </button>
        </header>
        <CalculatorForm {...model} />
        {error && (
          <p role="alert" className="bank-notice bank-error bank-calculator-message">
            {error}
          </p>
        )}
        {noMatch && (
          <p role="status" className="bank-none bank-calculator-message">
            Tidak ada acuan harga yang cocok.
          </p>
        )}
        {(estimate || similarCandidates.length > 0 || similarUnavailable) && (
          <div className="bank-calculator-result" data-stale={!!model.quantityError}>
            <div className="bank-calculator-references">
              {estimate && (
                <ReferenceTable
                  estimate={estimate}
                  references={references}
                  heading={referencesHeading}
                />
              )}
              {similarCandidates.length > 0 && (
                <SimilarTable
                  candidates={similarCandidates}
                  unit={estimate?.unit ?? model.unit}
                  more={!!estimate}
                  busy={model.busy}
                  onUse={() => {
                    focusReferences.current = true;
                    return model.applySimilar();
                  }}
                />
              )}
              {similarUnavailable && (
                <p className="bank-similar-unavailable">Acuan mirip tidak tersedia</p>
              )}
            </div>
            {estimate && <EstimateResult estimate={estimate} references={references} />}
          </div>
        )}
      </section>
    </div>
  );
}

function CalculatorForm(model: CalculatorModel) {
  return (
    <form
      className="bank-calculator-form"
      onSubmit={(e) => {
        e.preventDefault();
        void model.calculate();
      }}
    >
      <div className="field bank-calculator-description">
        <label htmlFor="bank-calculator-description">Uraian pekerjaan</label>
        <span className="search">
          <MagnifyingGlass aria-hidden="true" />
          <input
            id="bank-calculator-description"
            value={model.description}
            placeholder="Pengecatan tangki"
            onChange={(e) => model.setDescription(e.target.value)}
          />
        </span>
      </div>
      <Field label="Satuan" htmlFor="bank-calculator-unit">
        <SelectField
          id="bank-calculator-unit"
          ariaLabel="Satuan"
          placeholder="Pilih satuan"
          items={model.units.map((unit) => ({ value: unit, label: unit }))}
          value={model.unit}
          onValueChange={model.setUnit}
        />
      </Field>
      <Field label="Kuantitas" htmlFor="bank-calculator-quantity" error={model.quantityError}>
        <input
          id="bank-calculator-quantity"
          inputMode="decimal"
          value={model.quantity}
          aria-invalid={!!model.quantityError}
          aria-describedby={model.quantityError ? "bank-calculator-quantity-error" : undefined}
          onChange={(e) => model.setQuantity(e.target.value)}
        />
      </Field>
      <button className="btn primary bank-calculator-submit" disabled={!model.canCalculate}>
        {model.busy ? (
          <CircleNotch size={16} className="spin" aria-hidden="true" />
        ) : (
          <Calculator size={16} aria-hidden="true" />
        )}
        Hitung estimasi
      </button>
    </form>
  );
}

function ReferenceTable({
  estimate,
  references,
  heading,
}: {
  estimate: Estimate;
  references: CalculatorReference[];
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section className="bank-calculator-part" aria-labelledby="bank-references-title">
      <h3 id="bank-references-title" ref={heading} tabIndex={-1}>
        Acuan harga
      </h3>
      <div className="table-scroll">
        <table className="table bank-reference-table" aria-labelledby="bank-references-title">
          <ReferenceHead unit={estimate.unit} />
          <tbody>
            {references.map((reference) => (
              <CalculatorReferenceRow key={reference.item.id} {...reference} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A reference with the link to its original file, when it can be opened. */
function CalculatorReferenceRow({ item, source, similar }: CalculatorReference) {
  return (
    <ReferenceRow item={item} similar={!!similar}>
      {source && (
        <a className="bank-source-link" href={source.path} download={source.name}>
          <FileXls size={16} aria-hidden="true" />
          Lihat sumber
          <span className="sr-only"> {source.name}</span>
        </a>
      )}
    </ReferenceRow>
  );
}

/**
 * The Acuan Mirip found and not used yet, with the columns of Acuan harga and one "Pakai acuan
 * mirip". `more`: they come on top of a harga from the words' references.
 */
function SimilarTable({
  candidates,
  unit,
  more,
  busy,
  onUse,
}: {
  candidates: CalculatorReference[];
  unit: string;
  more: boolean;
  busy: boolean;
  onUse: () => Promise<void>;
}) {
  const title = `${more ? "+" : ""}${candidates.length} acuan mirip`;
  return (
    <section className="bank-calculator-part" aria-labelledby="bank-similar-title">
      <h3 id="bank-similar-title">{title}</h3>
      <div className="table-scroll">
        <table className="table bank-reference-table" aria-labelledby="bank-similar-title">
          <ReferenceHead unit={unit} />
          <tbody>
            {candidates.map((reference) => (
              <CalculatorReferenceRow key={reference.item.id} {...reference} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="bank-similar-use">
        <button type="button" className="btn" disabled={busy} onClick={() => void onUse()}>
          Pakai acuan mirip
        </button>
      </div>
    </section>
  );
}

/**
 * How many references the harga comes from and how far the Total per satuan of those still shown
 * spreads: "1 acuan" alone, one harga when they are all the same, otherwise the lowest to the
 * highest.
 */
function referenceSpread(estimate: Estimate, references: readonly CalculatorReference[]) {
  const used = estimate.referenceIds.length;
  const range = priceRange(references.map((reference) => reference.item));
  if (used < 2 || !range) return `${used} acuan`;
  const prices =
    range.lowest === range.highest
      ? rupiah(range.lowest)
      : `${rupiah(range.lowest)} – ${rupiah(range.highest)}`;
  return `${used} acuan · ${prices} / ${estimate.unit}`;
}

function EstimateResult({
  estimate,
  references,
}: {
  estimate: Estimate;
  references: CalculatorReference[];
}) {
  const unit = estimate.unit;
  return (
    <section
      className="bank-calculator-part bank-calculator-out"
      aria-labelledby="bank-result-title"
      aria-live="polite"
    >
      <h3 id="bank-result-title">Hasil estimasi</h3>
      <div className="bank-unit-price">
        <span>Harga satuan acuan</span>
        <strong>
          {rupiah(estimate.unitPrice)} / {unit}
        </strong>
      </div>
      <p className="bank-reference-spread">{referenceSpread(estimate, references)}</p>
      <dl className="bank-result-lines">
        <div>
          <dt>Material / {unit}</dt>
          <dd>{rupiah(estimate.material)}</dd>
        </div>
        <div>
          <dt>Jasa / {unit}</dt>
          <dd>{rupiah(estimate.service)}</dd>
        </div>
      </dl>
      <div className="bank-result-total">
        <div>
          <strong>Total estimasi</strong>
          <span>
            {amount(estimate.quantity)} {unit} × {rupiah(estimate.unitPrice)} / {unit}
          </span>
        </div>
        <strong className="bank-result-big">{rupiah(estimate.total)}</strong>
      </div>
      <dl className="bank-result-lines">
        <div>
          <dt>Total material</dt>
          <dd>{rupiah(estimate.totalMaterial)}</dd>
        </div>
        <div>
          <dt>Total jasa</dt>
          <dd>{rupiah(estimate.totalService)}</dd>
        </div>
      </dl>
    </section>
  );
}
