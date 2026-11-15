// Writes the synthetic Form A5 PDFs to public/files/ and records their SHA-256 in the file
// registry. Run with `npm run fixtures:synthetic`; the same data always gives the same bytes.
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

const root = fileURLToPath(new URL("..", import.meta.url));
const registryPath = path.join(root, "src/infrastructure/local/fixtures/file-registry.json");
const registry: { id: string }[] = JSON.parse(await readFile(registryPath, "utf8"));

for (const { procurement, vendor } of syntheticFormsA5()) {
  const bytes = await renderFormA5Pdf(procurement, vendor);
  const entry = formA5RegistryEntry(vendor);
  await writeFile(path.join(root, "public", entry.path), bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const registered = { ...entry, sha256 };
  const index = registry.findIndex((file) => file.id === entry.id);
  if (index < 0) registry.push(registered);
  else registry[index] = registered;
}

const options = { ...(await resolveConfig(registryPath)), parser: "json" };
await writeFile(registryPath, await format(JSON.stringify(registry, null, 2), options));
console.log(`${syntheticFormsA5().length} Form A5 sintetis ditulis; sidik berkas diperbarui.`);
