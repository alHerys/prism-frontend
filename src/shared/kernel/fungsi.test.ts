// @vitest-environment node
import { expect, it } from "vitest";
import { FUNGSI, matchFungsi, shortFungsi } from "./fungsi";

it("holds the 15 fixed Fungsi and matches a name only exactly", () => {
  expect(FUNGSI).toHaveLength(15);
  expect(matchFungsi("  hsse   KALIMANTAN ")).toBe("HSSE Kalimantan");
  expect(matchFungsi("HSSE")).toBeUndefined();
  expect(matchFungsi(undefined)).toBeUndefined();
});

it("drops the region suffix for tight spots", () => {
  expect(shortFungsi("Distribution Reliability & Engineering Kalimantan")).toBe(
    "Distribution Reliability & Engineering",
  );
  expect(shortFungsi("Finance Region Kalimantan")).toBe("Finance");
  expect(shortFungsi("Sepinggan Group")).toBe("Sepinggan Group");
});
