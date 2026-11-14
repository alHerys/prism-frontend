import { expect, it } from "vitest";
import type { CostComponents } from "./models";
import { reconcileCostComponents } from "./cost-components";

// Invented figures; the printed totals agree with the lines.
const table = (): CostComponents => ({
  goods: [
    { name: "Material", domestic: "300", foreign: "400", total: "700" },
    { name: "Peralatan", domestic: "200", foreign: "100", total: "300" },
  ],
  services: [{ name: "Manajemen", domestic: "160", foreign: "240", total: "400" }],
  printed: {
    goods: { domestic: "500", foreign: "500", total: "1000" },
    services: { domestic: "160", foreign: "240", total: "400" },
    combined: { domestic: "660", foreign: "740", total: "1400" },
    offerTotal: "1405",
  },
});

it("computes every total from the lines and KNB", () => {
  const corrected = table();
  corrected.goods[0].domestic = "350";
  corrected.services[0].foreign = "250.5";

  expect(reconcileCostComponents(corrected, "5")).toMatchObject({
    lineTotals: { goods: ["750", "300"], services: ["410.5"] },
    totals: {
      goods: { domestic: "550", foreign: "500", total: "1050" },
      services: { domestic: "160", foreign: "250.5", total: "410.5" },
      combined: { domestic: "710", foreign: "750.5", total: "1460.5" },
      offerTotal: "1465.5",
    },
  });
});

it("lists each printed total that differs from the computed one", () => {
  const printed = table();
  printed.goods[1].total = "301";
  printed.printed.goods.total = "1001";
  printed.printed.combined = { domestic: "660.00", foreign: "740", total: "1401" };
  printed.printed.offerTotal = "1399";

  expect(reconcileCostComponents(printed, "5").differences).toEqual([
    {
      where: { kind: "line", section: "goods", index: 1 },
      printed: "301",
      computed: "300",
      difference: "1",
    },
    {
      where: { kind: "subtotal", section: "goods", column: "total" },
      printed: "1001",
      computed: "1000",
      difference: "1",
    },
    {
      where: { kind: "combined", column: "total" },
      printed: "1401",
      computed: "1400",
      difference: "1",
    },
    { where: { kind: "offerTotal" }, printed: "1399", computed: "1405", difference: "6" },
  ]);
  expect(reconcileCostComponents(table(), "5").differences).toEqual([]);
});
