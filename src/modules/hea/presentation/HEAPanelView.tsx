import type { HEAPanelProps } from "./input-models";
import type { HEAPanelModel } from "./view-models";
import { HEAPreferences } from "./HEAPreferences";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import "../../../shared/styles/evaluation.css";

export function HEAPanelView({
  ResultView,
  ...model
}: HEAPanelModel & Pick<HEAPanelProps, "ResultView">) {
  const unopened = model.unopenedDocumentNames.length > 0 && (
    <p>
      Buka Form A5 berikut, lalu kembali ke halaman ini: {model.unopenedDocumentNames.join(", ")}.
    </p>
  );
  if (!model.eligibleDocumentIds.length)
    return (
      <section className="panel hea-result-empty" aria-label="Evaluasi HEA belum tersedia">
        <WarningCircle size={36} aria-hidden="true" />
        <h3>HEA belum dapat dihitung</h3>
        {unopened || <p>Unggah Form A5 vendor untuk menghitung HEA.</p>}
      </section>
    );
  return (
    <div className="evaluation-workflow hea-workflow">
      <HEAPreferences {...model} />
      {model.chosen ? (
        <ResultView
          snapshot={model.chosen}
          procurement={model.p}
          canOpenWhatIf={model.canOpenWhatIf}
        />
      ) : (
        <section className="panel hea-result-empty" aria-label="Leaderboard HEA belum tersedia">
          <WarningCircle size={36} aria-hidden="true" />
          <h2>Leaderboard belum tersedia</h2>
          <p>Isi preferensi barang dan jasa, lalu tekan Simpan untuk menghitung leaderboard.</p>
          {unopened}
        </section>
      )}
    </div>
  );
}
