// Writes the synthetic Form A5 PDFs and the OE and Penawaran workbooks to public/files/ and records
// their SHA-256 in the file registry. Run with `npm run fixtures:synthetic`; the same data always
// gives the same bytes.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { format, resolveConfig } from "prettier";
import {
  formA5RegistryEntry,
  syntheticFormsA5,
} from "../src/infrastructure/local/fixtures/synthetic/form-a5";
import { renderFormA5Pdf } from "../src/infrastructure/local/fixtures/synthetic/form-a5-pdf";
import {
  historicalPriceFiles,
  historicalRegistryEntry,
  priceRegistryEntry,
  syntheticPriceFiles,
} from "../src/infrastructure/local/fixtures/synthetic/price-files";
import {
  renderOfferXlsx,
  renderOwnerEstimateXlsx,
} from "../src/infrastructure/local/fixtures/synthetic/price-xlsx";

const root = fileURLToPath(new URL("..", import.meta.url));
const registryPath = path.join(root, "src/infrastructure/local/fixtures/file-registry.json");
const registry: { id: string }[] = JSON.parse(await readFile(registryPath, "utf8"));

async function register(entry: { id: string; path: string }, bytes: Uint8Array) {
  await writeFile(path.join(root, "public", entry.path), bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const registered = { ...entry, sha256 };
  const index = registry.findIndex((file) => file.id === entry.id);
  if (index < 0) registry.push(registered);
  else registry[index] = registered;
}

for (const { procurement, vendor } of syntheticFormsA5())
  await register(formA5RegistryEntry(vendor), await renderFormA5Pdf(procurement, vendor));

// The registry keeps only names and SHA-256 of a workbook; its lines come from the data module.
for (const file of syntheticPriceFiles())
  await register(
    priceRegistryEntry(file),
    file.vendor
      ? await renderOfferXlsx(file.procurement, file.vendor)
      : await renderOwnerEstimateXlsx(file.procurement),
  );

for (const file of historicalPriceFiles())
  await register(historicalRegistryEntry(file), await renderOwnerEstimateXlsx(file.procurement));

const options = { ...(await resolveConfig(registryPath)), parser: "json" };
await writeFile(registryPath, await format(JSON.stringify(registry, null, 2), options));
console.log(
  `${syntheticFormsA5().length} Form A5 dan ${syntheticPriceFiles().length + historicalPriceFiles().length} workbook sintetis ditulis; sidik berkas diperbarui.`,
);
