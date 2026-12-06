import { ArrowDown } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUp } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { Info } from "@phosphor-icons/react/dist/csr/Info";
import { Hint } from "../../../shared/ui/hint";
import type { SimulatedResult, WhatIfResult } from "../application/what-if";
import type { WhatIfForm } from "../domain/what-if";
import { amount, millions, rupiah, rupiahSign, signedRupiah } from "../application/what-if-format";

const ROW = 60;
const tone = (sign: number) => (sign < 0 ? "is-good" : sign > 0 ? "is-bad" : undefined);

export function SummaryCard({
  vendorName,
  before,
  after,
}: {
  vendorName: string;
  before: WhatIfResult;
  after: SimulatedResult;
}) {
  const moved = before.rank - after.rank;
  return (
    <section className="what-if-card what-if-summary" aria-label="Ringkasan Vendor terpilih">
      <div>
        <span className="what-if-label">Vendor terpilih</span>
        <strong className="what-if-summary-name">{vendorName}</strong>
      </div>
      <div>
        <span className="what-if-label">HEA Titik Awal</span>
        <strong className="what-if-summary-number">{rupiah(before.hea)}</strong>
      </div>
      <div>
        <span className="what-if-label">HEA Simulasi</span>
        <strong className="what-if-summary-number">{rupiah(after.hea)}</strong>
      </div>
      <div>
        <span className="what-if-label">Perubahan Peringkat</span>
        {moved === 0 ? (
          <strong className="what-if-summary-none">Tidak ada</strong>
        ) : (
          <strong className="what-if-summary-rank">
            {before.rank}
            <ArrowRight size={18} aria-label="menjadi" />
            <span className={tone(-moved)}>{after.rank}</span>
            {after.tied && <span className="what-if-status">Seri</span>}
          </strong>
        )}
      </div>
    </section>
  );
}

export function CompositionCard({ form }: { form: WhatIfForm }) {
  const groups = [
    ["Barang", form.goodsTotal],
    ["Jasa", form.servicesTotal],
  ] as const;
  return (
    <section className="what-if-card" aria-label="Komposisi Biaya">
      <h2 className="what-if-card-title">Komposisi Biaya</h2>
      <div className="what-if-composition">
        {groups.map(([label, totals]) => {
          const total = millions(totals.total);
          const share = (value: string) => `${(millions(value) / total) * 100}%`;
          return (
            <div className="what-if-composition-row" key={label}>
              <span className="what-if-composition-label">
                <strong>{label}</strong>
                <span>({rupiah(totals.total)})</span>
              </span>
              <div className="what-if-composition-bar">
                {total === 0 ? (
                  <span className="what-if-composition-empty">–</span>
                ) : (
                  <>
                    {rupiahSign(totals.domestic) > 0 && (
                      <span className="is-domestic" style={{ width: share(totals.domestic) }}>
                        {amount(totals.domestic)}
                      </span>
                    )}
                    {rupiahSign(totals.foreign) > 0 && (
                      <span className="is-foreign" style={{ width: share(totals.foreign) }}>
                        {amount(totals.foreign)}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
        <div className="what-if-legend">
          <span>
            <i className="is-domestic" /> Biaya Dalam Negeri
          </span>
          <span>
            <i className="is-foreign" /> Biaya Luar Negeri
          </span>
        </div>
      </div>
    </section>
  );
}

function preferenceChanges(before: WhatIfResult, after: WhatIfResult) {
  return (["goods", "services"] as const)
    .filter((kind) => before.preference[kind] !== after.preference[kind])
    .map((kind) => ({
      gained: after.preference[kind],
      text: `Preferensi ${kind === "goods" ? "barang" : "jasa"} ${after.preference[kind] ? "didapat" : "hilang"}`,
    }));
}

function RankName({ row }: { row: WhatIfResult }) {
  return (
    <span className="what-if-rank-text">
      <strong>{row.vendorName}</strong>
      <span>{rupiah(row.hea)}</span>
    </span>
  );
}

export function RankingCard({
  before,
  after,
  selectedId,
}: {
  before: readonly WhatIfResult[];
  after: readonly SimulatedResult[];
  selectedId: string;
}) {
  const height = Math.max(before.length, 1) * ROW;
  const selected = (vendorId: string) => (vendorId === selectedId ? "is-selected" : undefined);
  return (
    <section className="what-if-card" aria-label="Peringkat Vendor">
      <h2 className="what-if-card-title">Peringkat Vendor</h2>
      <div className="what-if-ranking">
        <div className="what-if-ranking-head">Titik Awal</div>
        <div className="what-if-ranking-head" />
        <div className="what-if-ranking-head">Simulasi</div>
        <div className="what-if-ranking-head is-change">Selisih HEA vs Titik Awal</div>
        <ol className="what-if-rank-list" style={{ height }}>
          {before.map((row) => (
            <li key={row.vendorId} className={selected(row.vendorId)} style={{ height: ROW }}>
              <span className="what-if-rank-box">{row.rank}</span>
              <RankName row={row} />
              {row.tied && <span className="what-if-status">Seri</span>}
            </li>
          ))}
        </ol>
        <svg
          className="what-if-rank-lines"
          viewBox={`0 0 90 ${height}`}
          style={{ height }}
          aria-hidden="true"
        >
          {before.map((row, from) => {
            const to = after.findIndex((other) => other.vendorId === row.vendorId);
            const y1 = from * ROW + ROW / 2,
              y2 = to * ROW + ROW / 2;
            return (
              <g key={row.vendorId} className={selected(row.vendorId)}>
                <line x1="8" y1={y1} x2="82" y2={y2} />
                <circle cx="8" cy={y1} r="3.5" />
                <circle cx="82" cy={y2} r="3.5" />
              </g>
            );
          })}
        </svg>
        <ol className="what-if-rank-list" style={{ height }}>
          {after.map((row) => {
            const was = before.find((other) => other.vendorId === row.vendorId)!;
            const moved = was.rank - row.rank;
            return (
              <li key={row.vendorId} className={selected(row.vendorId)} style={{ height: ROW }}>
                <span className="what-if-rank-stack">
                  <span className="what-if-rank-box">{row.rank}</span>
                  {moved !== 0 && (
                    <span className={`what-if-rank-move ${tone(-moved)}`}>
                      {moved > 0 ? (
                        <ArrowUp size={12} aria-label="naik" />
                      ) : (
                        <ArrowDown size={12} aria-label="turun" />
                      )}
                      {Math.abs(moved)}
                    </span>
                  )}
                </span>
                <RankName row={row} />
                {row.tied && <span className="what-if-status">Seri</span>}
                {preferenceChanges(was, row).map((change) => (
                  <Hint key={change.text} label={change.text}>
                    <span
                      className={`what-if-preference-icon ${change.gained ? "is-good" : "is-bad"}`}
                      tabIndex={0}
                      aria-label={change.text}
                    >
                      <Info size={16} weight="bold" />
                    </span>
                  </Hint>
                ))}
              </li>
            );
          })}
        </ol>
        <ol className="what-if-rank-list is-change" style={{ height }}>
          {after.map((row) => (
            <li key={row.vendorId} className={selected(row.vendorId)} style={{ height: ROW }}>
              <span className={tone(rupiahSign(row.heaChange))}>{signedRupiah(row.heaChange)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** About three round steps that cover `max`. */
function step(max: number) {
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  const scaled = raw / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
}

export function GapCard({
  after,
  selectedId,
}: {
  after: readonly SimulatedResult[];
  selectedId: string;
}) {
  const rows = after.filter((row) => row.vendorId !== selectedId);
  const largest = Math.max(...rows.map((row) => millions(row.gapToFirst)), 1);
  const size = step(largest);
  const top = Math.ceil(largest / size) * size;
  const ticks = Array.from({ length: Math.round(top / size) + 1 }, (_, index) => index * size);
  const at = (value: number) => `${(value / top) * 100}%`;
  return (
    <section className="what-if-card" aria-label="Jarak HEA ke peringkat 1">
      <h2 className="what-if-card-title">Jarak HEA ke peringkat 1</h2>
      {rows.length === 0 ? (
        <p className="what-if-card-empty">Tidak ada vendor lain</p>
      ) : (
        <div className="what-if-gap">
          <div className="what-if-gap-head">
            <span>Peringkat</span>
            <span>Vendor</span>
            <span>Selisih HEA</span>
          </div>
          {rows.map((row) => {
            const gap = millions(row.gapToFirst);
            return (
              <div className="what-if-gap-row" key={row.vendorId}>
                <span className="what-if-rank-box">{row.rank}</span>
                <strong className="what-if-gap-name">{row.vendorName}</strong>
                <div className="what-if-gap-track">
                  {ticks.map((tick) => (
                    <span key={tick} className="what-if-gap-grid" style={{ left: at(tick) }} />
                  ))}
                  {rupiahSign(row.gapToFirst) === 0 ? (
                    <span className="what-if-gap-dot" />
                  ) : (
                    <span className="what-if-gap-bar" style={{ width: at(gap) }} />
                  )}
                  <span className="what-if-gap-value" style={{ left: at(Math.min(gap, top)) }}>
                    {rupiah(row.gapToFirst)}
                  </span>
                </div>
              </div>
            );
          })}
          <div className="what-if-gap-axis">
            <span />
            <span />
            <div className="what-if-gap-ticks">
              {ticks.map((tick) => (
                <span key={tick} style={{ left: at(tick) }}>
                  {tick.toLocaleString("id-ID")}
                </span>
              ))}
              <em>Rp juta</em>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
