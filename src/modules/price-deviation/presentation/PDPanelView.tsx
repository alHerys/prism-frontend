import { Link } from "react-router";
import type { PDPanelProps } from "./input-models";
import type { PDPanelModel } from "./view-models";
import type { PriceEmptyReason } from "../application/vendor-result";
import { EmptyState } from "../../../shared/ui/empty-state";
import { SelectField } from "../../../shared/ui/select-field";
import "../../../shared/styles/evaluation.css";
import "../../../shared/styles/price-deviation.css";

const guidance: Record<PriceEmptyReason, { title: string; text: string; action?: "vendor" }> = {
  "no-vendors": {
    title: "Belum ada vendor",
    text: "Tambahkan vendor dan dokumennya sebelum melihat Harga Timpang.",
  },
  "choose-vendor": {
    title: "Pilih vendor untuk melihat hasil Harga Timpang.",
    text: "Hasil dan laporan ditampilkan untuk satu vendor yang dipilih.",
  },
  "no-oe": {
    title: "Belum ada OE",
    text: "",
  },
  "oe-review": {
    title: "OE belum dibuka",
    text: "Buka OE pengadaan, lalu kembali ke halaman ini.",
  },
  "no-offer": {
    title: "Belum ada Rincian Penawaran untuk vendor ini",
    text: "Unggah dan simpan Rincian Penawaran vendor yang dipilih.",
    action: "vendor",
  },
  "offer-review": {
    title: "Rincian Penawaran belum dibuka",
    text: "Buka penawaran vendor ini, lalu kembali ke halaman ini.",
    action: "vendor",
  },
  "no-result": {
    title: "Belum ada hasil Harga Timpang untuk vendor ini",
    text: "Sumber sudah tersimpan, tetapi hasil untuk penawaran ini belum tersedia.",
    action: "vendor",
  },
};

export function PDPanelView({
  ResultView,
  p,
  vendors,
  vendor,
  result,
  selectVendor,
}: PDPanelModel & Pick<PDPanelProps, "ResultView">) {
  const empty = result.kind === "empty" ? guidance[result.reason] : undefined;
  const noOe = result.kind === "empty" && result.reason === "no-oe";
  const locked = result.kind === "empty" && result.documentName ? result : undefined;
  return (
    <div className="evaluation-workflow price-workflow">
      {noOe ? null : (
        <section className="panel price-vendor-selector" aria-label="Pilihan vendor Harga Timpang">
          <div className="field">
            <label htmlFor="price-vendor">Vendor</label>
            <SelectField
              id="price-vendor"
              ariaLabel="Vendor Harga Timpang"
              placeholder="Pilih vendor"
              value={vendor?.id ?? ""}
              items={vendors.map((v) => ({ value: v.id, label: v.name }))}
              onValueChange={selectVendor}
              disabled={!vendors.length}
            />
          </div>
          {vendor && (
            <div className="price-vendor-context">
              <strong>{vendor.name}</strong>
              {result.kind === "ready" && <p>Penawaran: {result.offerName}</p>}
            </div>
          )}
        </section>
      )}
      {result.kind === "ready" ? (
        <ResultView key={result.snapshot.id} snapshot={result.snapshot} procurement={p} />
      ) : (
        empty && (
          <section className="panel">
            <EmptyState
              title={locked?.incomplete ? `${locked.documentName} belum lengkap` : empty.title}
            >
              {locked
                ? locked.incomplete
                  ? `Masih ada nilai yang belum tersedia di ${locked.documentName}. Buka dokumen itu dan lengkapi nilainya.`
                  : `Buka ${locked.documentName}, lalu kembali ke halaman ini.`
                : empty.text}
              {empty.action && vendor && (
                <p>
                  <Link
                    className="btn"
                    to={`/pengadaan/${encodeURIComponent(p.id)}?tab=ringkasan&vendor=${encodeURIComponent(vendor.id)}`}
                  >
                    Buka dokumen vendor
                  </Link>
                </p>
              )}
            </EmptyState>
          </section>
        )
      )}
    </div>
  );
}
