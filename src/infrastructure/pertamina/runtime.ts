import { createPertaminaSpreadsheets } from "./spreadsheets";
import { resolvePriceSnapshotScope } from "../../modules/price-deviation/application/queries";
import { createLocalRuntime } from "../local/runtime-factory";
import { createA5Publication } from "../local/intake/intake-publication";
import { parseOwnerEstimate } from "../owner-estimate/parser";
import { parseOfferSpreadsheet } from "../spreadsheet/offer-parser";
import type { SpreadsheetSheet } from "../../modules/documents/domain/spreadsheet";
import type { PertaminaCatalog } from "./catalog";
import { validateCatalog } from "./catalog";
import { createPreparedA5Extraction, recognizeSource } from "./sources";
import { createEvaluationCoordinator } from "./evaluations";
import type { EvaluationCoordinator } from "./evaluations";
import { createSavingDocuments } from "./documents";
import { createCalculatingHEA } from "./preferences";
import { seedPertamina } from "./seed";
import { currentResultStore } from "./result-store";
import { copy } from "../../shared/kernel/validation";
import { addVendor } from "../local/procurement/procurement";
import { estimate } from "../local/historical/historical";
import { bankReferences } from "../local/historical/bank-references";
import { unitPriceAid } from "../../modules/historical-prices/domain/oe-workspace-prices";
import type { SignedInAccount } from "../../shared/kernel/actor";

export function createPertaminaRuntime(
  catalog: PertaminaCatalog,
  sheets: { oe: SpreadsheetSheet; offer: SpreadsheetSheet },
  signedInAccount?: SignedInAccount,
) {
  let evaluations!: EvaluationCoordinator;
  const configure: NonNullable<Parameters<typeof createLocalRuntime>[3]> = (base, store) => {
    evaluations = createEvaluationCoordinator(store, catalog);
    const { ownerEstimate, offerSpreadsheet } = createPertaminaSpreadsheets(
      store,
      catalog,
      evaluations,
    );
    const publication = createA5Publication(store, evaluations.refreshHEA);
    seedPertamina(store, catalog, sheets, evaluations);
    return {
      ...base,
      // The demo folders of OE Historis hold synthetic files only.
      historicalDrive: undefined,
      // So do the sample scores of Acuan Mirip: Pertamina data has none.
      historicalPricesGateway: {
        ...base.historicalPricesGateway,
        estimate: (input) => estimate(store, input),
        unitPriceAids: async (requests) =>
          requests.map((request) => unitPriceAid(bankReferences(store.state), request)),
      },
      reviewWorkflow: "SAVE_CONFIRMS",
      ownerEstimate,
      offerSpreadsheet,
      documentsGateway: createSavingDocuments(store, base.documentsGateway, evaluations, catalog),
      procurementGateway: {
        ...base.procurementGateway,
        addVendor: (...args) => addVendor(store, ...args, evaluations.refreshHEA),
      },
      heaGateway: createCalculatingHEA(store, evaluations),
      intake: { ...base.intake, extraction: createPreparedA5Extraction(catalog), publication },
      processing: {
        process: async (file, kind, progress) => {
          progress("Membaca dokumen");
          return (await recognizeSource(catalog, file, kind)).source;
        },
        availableSources: () => [
          ...catalog.sources.map(copy),
          ...base.intake.assets.sources().map((s) => ({ ...s, kind: "FORM_A5" as const })),
          ...ownerEstimate.sources(),
          ...offerSpreadsheet.sources(),
        ],
      },
    };
  };
  const runtime = createLocalRuntime(false, false, undefined, configure, signedInAccount);
  return withCurrentResults(runtime, evaluations);
}

function withCurrentResults(
  runtime: ReturnType<typeof createLocalRuntime>,
  evaluations: EvaluationCoordinator,
) {
  return {
    ...runtime,
    hea: {
      ...runtime.hea,
      queries: currentResultStore(
        runtime.hea.queries,
        (s) => s.module !== "HEA" || evaluations.currentHEA(s.procurementId) === s.id,
      ),
    },
    priceDeviation: {
      ...runtime.priceDeviation,
      queries: currentResultStore(
        runtime.priceDeviation.queries,
        (s) =>
          s.module !== "PRICE_DEVIATION" ||
          evaluations.currentPrice(
            s.procurementId,
            resolvePriceSnapshotScope(s)?.vendorId ?? "",
          ) === s.id,
      ),
    },
  };
}

export async function loadPertaminaRuntime(signedInAccount?: SignedInAccount) {
  const response = await fetch("/_pertamina/catalog.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Data pengadaan belum dapat dimuat. Coba muat ulang halaman.");
  const catalog = validateCatalog(await response.json());
  const read = async (kind: "OE" | "OFFER") => {
    const source = catalog.sources.find((s) => s.kind === kind)!;
    const response = await fetch(source.path);
    if (!response.ok) throw new Error("Sumber spreadsheet tidak dapat dibuka.");
    const bytes = await response.arrayBuffer();
    const known = await recognizeSource(
      catalog,
      { name: source.name, size: bytes.byteLength, arrayBuffer: async () => bytes },
      kind,
    );
    const sheets = await (kind === "OE" ? parseOwnerEstimate : parseOfferSpreadsheet)(
      await known.file.arrayBuffer(),
    );
    if (sheets.length !== 1)
      throw new Error("Paket sumber harus memiliki satu tabel detail terpilih.");
    return sheets[0];
  };
  const [oe, offer] = await Promise.all([read("OE"), read("OFFER")]);
  return createPertaminaRuntime(catalog, { oe, offer }, signedInAccount);
}
