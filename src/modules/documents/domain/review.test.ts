import { expect, it } from "vitest";
import type { DocumentRecord } from "./models";
import { reviewExitState } from "./review";

const base = {
  status: "REVIEW_REQUIRED",
  warnings: [],
} as unknown as DocumentRecord;
const sheet = (state: "AVAILABLE" | "UNAVAILABLE") => ({
  candidate: {
    rows: [
      {
        id: "r",
        description: "Pekerjaan",
        material: { state, value: "1" },
        service: { state: "AVAILABLE", value: "1" },
      },
    ],
  },
});
const oe = (state: "AVAILABLE" | "UNAVAILABLE") =>
  ({ ...base, kind: "OE", ownerEstimate: sheet(state) }) as unknown as DocumentRecord;

it("confirms a readable document that is still a draft", () => {
  expect(reviewExitState({ ...base, kind: "FORM_A5", reviewed: {} } as DocumentRecord)).toBe(
    "confirm",
  );
  expect(reviewExitState(oe("AVAILABLE"))).toBe("confirm");
});
it("never confirms a document without readable data", () => {
  expect(reviewExitState({ ...base, kind: "FORM_A5" })).toBe("unavailable");
  expect(reviewExitState({ ...base, kind: "OE" })).toBe("unavailable");
  expect(reviewExitState({ ...base, kind: "OFFER" })).toBe("unavailable");
});
it("holds a table with values that are still unavailable", () => {
  expect(
    reviewExitState({
      ...base,
      kind: "OE",
      ownerEstimate: {
        candidate: {
          rows: [{ id: "r", description: "", material: { state: "UNAVAILABLE" } }],
        },
      },
    } as unknown as DocumentRecord),
  ).toBe("unresolved");
});
it("leaves archived, already confirmed and Bank Data documents alone", () => {
  expect(reviewExitState({ ...oe("AVAILABLE"), removedAt: "2026-11-09" })).toBe("settled");
  expect(reviewExitState({ ...oe("AVAILABLE"), supersededBy: "doc-2" })).toBe("settled");
  expect(reviewExitState({ ...oe("AVAILABLE"), status: "CONFIRMED" })).toBe("settled");
  expect(reviewExitState({ ...base, kind: "HISTORICAL_OE" })).toBe("settled");
});
