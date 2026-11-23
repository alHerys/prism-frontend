import { expect, it } from "vitest";
import { nextProcurementNumber, numberingYear } from "./numbering";

const at = (iso: string) => new Date(iso);

it("starts each year at 001", () => {
  expect(nextProcurementNumber([], at("2026-11-23T03:00:00Z"))).toBe("PRC-2026-001");
  expect(nextProcurementNumber(["PRC-2025-120"], at("2026-01-05T03:00:00Z"))).toBe("PRC-2026-001");
});

it("continues after the highest number of the year and ignores other formats", () => {
  expect(
    nextProcurementNumber(
      ["PRC-2026-007", "PRC-2026-003", "UJI-001", "PRC-2026-x", "PRC-2025-120"],
      at("2026-11-23T03:00:00Z"),
    ),
  ).toBe("PRC-2026-008");
});

it("grows to four digits after 999", () => {
  expect(nextProcurementNumber(["PRC-2026-999"], at("2026-11-23T03:00:00Z"))).toBe("PRC-2026-1000");
});

it("counts the year in WIB, not UTC", () => {
  expect(numberingYear(at("2026-12-31T16:59:00Z"))).toBe(2026);
  expect(numberingYear(at("2026-12-31T17:00:00Z"))).toBe(2027);
});
