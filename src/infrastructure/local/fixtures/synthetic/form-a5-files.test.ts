// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import registry from "../file-registry.json";
import { recognizeFile } from "../../documents/file-registry";
import { createTestSession } from "../../testing/test-session";
import { OWNER_NAME } from "./data";
import {
  formA5RegistryEntry,
  formA5Values,
  formatAmount,
  formatTkdn,
  printedA5Values,
  printedOfferTotal,
  syntheticFormsA5,
} from "./form-a5";
import { renderFormA5Pdf } from "./form-a5-pdf";

const forms = syntheticFormsA5();
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const onDisk = (path: string) =>
  readFileSync(new URL(`../../../../../public${path}`, import.meta.url));

/** The text a PDF prints: every string shown in its content streams, in drawing order. */
function printedText(bytes: Uint8Array) {
  const raw = Buffer.from(bytes).toString("latin1");
  const shown: string[] = [];
  for (const [, stream] of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(stream, "latin1")).toString("latin1");
    } catch {
      continue;
    }
    for (const [, hex] of content.matchAll(/<([0-9A-Fa-f]+)> Tj/g))
      shown.push(Buffer.from(hex, "hex").toString("latin1"));
  }
  return shown;
}

describe("synthetic Form A5 files", () => {
  it("registers each Form A5 with the SHA-256 of its file and the reading the data gives", () => {
    for (const { vendor, form } of forms) {
      const registered = registry.find((file) => file.id === form.fixtureId);
      expect(registered).toEqual({
        ...formA5RegistryEntry(vendor),
        sha256: sha256(onDisk(`/files/${form.fileName}`)),
      });
    }
  });

  it("writes the same bytes again from unchanged data", async () => {
    for (const { procurement, vendor, form } of forms) {
      const first = await renderFormA5Pdf(procurement, vendor);
      const again = await renderFormA5Pdf(procurement, vendor);
      expect(sha256(again)).toBe(sha256(first));
      // The committed file is what the generator writes now, so the registry hash stays.
      expect(sha256(first)).toBe(registry.find((file) => file.id === form.fixtureId)!.sha256);
    }
  });

  it("prints the figures of the data module in the Vendor's own format", () => {
    for (const { procurement, vendor, form } of forms) {
      const text = printedText(onDisk(`/files/${form.fileName}`));
      const values = printedA5Values(form);
      const money = (amount: string) => formatAmount(form.style, amount);
      expect(text).toEqual(
        expect.arrayContaining([
          "FORM A5",
          vendor.name,
          procurement.name,
          procurement.location,
          vendor.signer,
          "Direktur",
          "Meterai",
          money(values.knb),
          money(printedOfferTotal(form)),
          formatTkdn(form.style, values.tkdn_barang),
          formatTkdn(form.style, values.tkdn_jasa),
        ]),
      );
      expect(text.join(" ")).toContain(OWNER_NAME);
      const table = values.komponen_biaya;
      if (!table) {
        expect(text).not.toContain("Komponen Biaya");
        expect(text).toEqual(expect.arrayContaining([money(values.hpb), money(values.hpj)]));
        continue;
      }
      const lines = [...table.goods, ...table.services];
      const totals = [table.printed.goods, table.printed.services, table.printed.combined];
      expect(text).toEqual(
        expect.arrayContaining([
          "Komponen Biaya",
          ...lines.map((line) => line.name),
          ...[...lines, ...totals].flatMap((line) =>
            [line.domestic, line.foreign, line.total].map(money),
          ),
        ]),
      );
    }
  });

  it("alternates the three Vendor styles with their number formats", () => {
    const styles = ["blue", "yellow", "plain"] as const;
    for (const procurement of new Set(forms.map(({ procurement }) => procurement)))
      procurement.vendors.forEach((vendor, index) =>
        expect(vendor.formA5.style).toBe(styles[index % 3]),
      );
    const text = (id: string) =>
      printedText(
        onDisk(`/files/${forms.find(({ form }) => form.fixtureId === id)!.form.fileName}`),
      );
    expect(text("a5-sungai-lebar")).toEqual(expect.arrayContaining(["2,400,000,000", "24.90%"]));
    // % TKDN on every line, and 1.234.567 numbers.
    expect(text("a5-kayu-ara")).toEqual(
      expect.arrayContaining(["1.750.000.000", "22,94%", "21,60%"]),
    );
    expect(text("a5-bukit-lumpang")).toEqual(expect.arrayContaining(["2.800.000.000", "45,00%"]));
    // A Vendor without Jasa prints dashes, not zeros.
    expect(text("a5-daya-lentera")).not.toContain("0");
  });

  it("names no real owner company and imitates no electronic stamp or signature", () => {
    for (const { form } of forms) {
      const bytes = onDisk(`/files/${form.fileName}`);
      const text = printedText(bytes).join(" ");
      for (const forbidden of [
        /pertamina/i,
        /patra niaga/i,
        /e-?meterai/i,
        /tanda tangan digital/i,
      ])
        expect(text + Buffer.from(bytes).toString("latin1")).not.toMatch(forbidden);
    }
  });

  it("gives the same reading again when a synthetic Form A5 is uploaded", async () => {
    const session = createTestSession(true, true);
    for (const { procurement, vendor, form } of forms) {
      const bytes = onDisk(`/files/${form.fileName}`);
      const recognized = await recognizeFile(new File([bytes], "unggah-ulang.pdf"), "FORM_A5");
      expect(recognized.id).toBe(form.fixtureId);
      expect(recognized.vendorName).toBe(vendor.name);
      const uploaded = await session.uploadRegisteredDocument({
        procurementId: procurement.id,
        vendorId: vendor.id,
        kind: "FORM_A5",
        fixtureId: recognized.id,
        name: form.fileName,
      });
      expect(uploaded.candidate).toEqual(formA5Values(form));
    }
  });

  it("reads one TKDN wrong, while the file and its source quote print the right one", () => {
    const misread = forms.filter(({ form }) => form.misread);
    expect(misread.map(({ form }) => form.fixtureId)).toEqual(["a5-lumut-samudra"]);
    const { form } = misread[0];
    expect(formA5Values(form)).toEqual({ ...printedA5Values(form), tkdn_jasa: "0.216" });
    expect(printedA5Values(form).tkdn_jasa).toBe("0.316");
    const registered = registry.find((file) => file.id === form.fixtureId)!;
    expect(registered.scenario).toBe("correction");
    expect(registered.values!.tkdn_jasa).toBe("0.316");
    expect(registered.sources!.find((source) => source.field === "tkdn_jasa")!.quote).toBe(
      "Sub Jumlah II (Jasa): % TKDN 31,60%",
    );
    expect(printedText(onDisk(`/files/${form.fileName}`))).toContain("31,60%");
  });
});
