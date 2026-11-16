// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { recognizeFile } from "../../documents/file-registry";
import { createTestSession } from "../../testing/test-session";
import { identifyOESheet } from "../../../../modules/documents/domain/owner-estimate";
import { syntheticPairs, syntheticPriceFiles } from "./price-files";
import { syntheticReading } from "./price-sheets";

const onDisk = (fileName: string) =>
  readFileSync(new URL(`../../../../../public/files/${fileName}`, import.meta.url));

describe("synthetic OE and Penawaran uploaded again", () => {
  // The jsdom tests check that the app's XLSX reader gives exactly `syntheticReading` for each file.
  it("are recognised and give the reading and Pasangan Item of the data module", async () => {
    const session = createTestSession();
    for (const file of syntheticPriceFiles()) {
      const { fixtureId, fileName } = file.offer ?? file.oe;
      const kind = file.offer ? "OFFER" : "OE";
      const recognized = await recognizeFile(
        new File([onDisk(fileName)], "unggah-ulang.xlsx"),
        kind,
      );
      expect(recognized.id).toBe(fixtureId);
      expect(recognized.vendorName).toBe(file.vendor?.name ?? null);
      // A Pengadaan of its own, so an OE never replaces another.
      const procurement = await session.createProcurement({
        name: `Unggah ulang ${fixtureId}`,
        number: `UNGGAH-${fixtureId}`,
        functionName: "Asset Operation Kalimantan",
        category: "Jasa",
      });
      const vendor = await session.addVendor(procurement.id, file.vendor?.name ?? "Vendor uji");
      const uploaded = await session.uploadRegisteredDocument({
        procurementId: procurement.id,
        ...(file.offer ? { vendorId: vendor.id } : {}),
        kind,
        fixtureId: recognized.id,
        name: fileName,
      });
      const reading = identifyOESheet(syntheticReading(fixtureId)!, uploaded.id);
      if (file.offer) {
        expect(uploaded.offerSpreadsheet!.candidate).toEqual(reading);
        expect(uploaded.pairs).toEqual(syntheticPairs(fixtureId));
      } else expect(uploaded.ownerEstimate!.candidate).toEqual(reading);
      expect(uploaded.status).toBe("REVIEW_REQUIRED");
    }
  });
});
