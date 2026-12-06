import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUUpLeft } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { Info } from "@phosphor-icons/react/dist/csr/Info";
import { useEffect, useRef } from "react";
import { Hint } from "../../../shared/ui/hint";
import { SelectField } from "../../../shared/ui/select-field";
import type { HargaTarget } from "../application/what-if";
import { percent, rupiah } from "../application/what-if-format";
import "./what-if-target.css";

const unreachable: Record<Extract<HargaTarget, { status: "unreachable" }>["reason"], string> = {
  knb: "KNB sudah melebihi HEA Vendor di peringkat ini",
  tied: "Dua Vendor di sekitar peringkat ini Seri, tidak ada celah di antaranya",
  zero: "Semua biaya Rp0, tidak ada yang dapat diubah",
  rounding: "Tidak ada nilai rupiah penuh yang menempatkan Vendor sendiri di peringkat ini",
};

const magnitude = (ratio: string) => percent(ratio.replace(/^-/, ""));

/**
 * Harga Target of the selected Vendor, at the top of the Form A5 panel, to the rank the Evaluator picks: the Jumlah Nilai Penawaran
 * before → after, Terapkan, and Urungkan once the Vendor holds the rank after Terapkan.
 */
export function WhatIfTargetBox({
  vendors,
  rank,
  target,
  readOnly,
  canUndo,
  onRank,
  onApply,
  onUndo,
}: {
  /** How many Vendors the Pengadaan has: the ranks to choose from. */
  vendors: number;
  rank: number;
  target: HargaTarget;
  /** A Skenario Tersimpan is shown: the Harga Target as saved, without Terapkan. */
  readOnly: boolean;
  /** Whether Urungkan can take back a Terapkan of this Vendor. */
  canUndo: boolean;
  onRank: (rank: number) => void;
  /** Each returns whether it changed the simulation. */
  onApply: () => boolean;
  onUndo: () => boolean;
}) {
  // Terapkan and Urungkan replace each other; keep focus on the button that takes over.
  const focusNext = useRef<"apply" | "undo">(undefined);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = undefined;
    if (next) box.current?.querySelector<HTMLElement>(`[data-target-action="${next}"]`)?.focus();
  }, [target, canUndo]);

  return (
    <section className="what-if-target" aria-label="Harga Target" ref={box}>
      <div className="what-if-target-head">
        <h3>Harga Target</h3>
        <span className="what-if-target-rank">
          Ubah harga ke peringkat
          <SelectField
            ariaLabel="Peringkat tujuan"
            value={String(rank)}
            onValueChange={(value) => onRank(Number(value))}
            items={Array.from({ length: vendors }, (_, index) => ({
              value: String(index + 1),
              label: String(index + 1),
            }))}
          />
        </span>
      </div>
      <div className="what-if-target-body">
        {target.status === "held" ? (
          <>
            <strong className="what-if-target-done">Sudah peringkat {rank}</strong>
            {canUndo && (
              <button
                type="button"
                className="btn small"
                data-target-action="undo"
                onClick={() => {
                  if (onUndo()) focusNext.current = "apply";
                }}
              >
                <ArrowUUpLeft aria-hidden="true" /> Urungkan
              </button>
            )}
          </>
        ) : target.status === "unreachable" ? (
          <Hint label={unreachable[target.reason]}>
            <strong className="what-if-target-off" tabIndex={0}>
              Tidak tercapai
            </strong>
          </Hint>
        ) : (
          <>
            <div className="what-if-target-change">
              <span className="what-if-label">Jumlah Nilai Penawaran</span>
              <span className="what-if-target-prices">
                <span className="what-if-target-from">{rupiah(target.offerTotal.now)}</span>
                <ArrowRight size={16} role="img" aria-label="menjadi" />
                <strong>{rupiah(target.offerTotal.target)}</strong>
                <span
                  className={`what-if-status-chip ${target.costs === "up" ? "is-warn" : "is-good"}`}
                >
                  {target.costs === "up" ? "+" : "−"}
                  {magnitude(target.offerChange)}
                </span>
              </span>
            </div>
            {!readOnly && (
              <button
                type="button"
                className="btn small primary"
                data-target-action="apply"
                onClick={() => {
                  if (onApply()) focusNext.current = "undo";
                }}
              >
                Terapkan
              </button>
            )}
          </>
        )}
      </div>
      {target.status === "reachable" && !readOnly && (
        <p className="what-if-target-note">
          <Info size={16} aria-hidden="true" />
          Seluruh penawaran berubah: semua biaya {target.costs === "up" ? "naik" : "turun"}{" "}
          {magnitude(target.change)}, KNB tetap.
        </p>
      )}
    </section>
  );
}
