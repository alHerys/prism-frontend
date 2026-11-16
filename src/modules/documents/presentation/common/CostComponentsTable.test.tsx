import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { CostComponents } from "../../domain/models";
import { CostComponentsTable } from "./CostComponentsTable";

const total = (domestic: string, foreign: string, sum: string) => ({
  domestic,
  foreign,
  total: sum,
});
const table: CostComponents = {
  goods: [{ name: "Pipa", domestic: "100", foreign: "50", total: "150" }],
  services: [{ name: "Pemasangan", domestic: "40", foreign: "10", total: "50" }],
  printed: {
    goods: total("100", "50", "150"),
    services: total("40", "10", "50"),
    combined: total("140", "60", "200"),
    offerTotal: "220",
  },
};

function Harness() {
  const [value, setValue] = useState(table);
  return <CostComponentsTable table={value} extracted={table} knb="20" onChange={setValue} />;
}

it("starts closed with Jumlah Nilai Penawaran and opens to correct a line", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const toggle = screen.getByRole("button", { name: /Komponen Biaya/ });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveTextContent("Rp220");
  expect(screen.queryByRole("table", { name: "Komponen Biaya" })).not.toBeInTheDocument();

  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const input = screen.getByLabelText("Biaya Dalam Negeri Pipa");
  await user.clear(input);
  await user.type(input, "110");
  await user.click(toggle);

  expect(toggle).toHaveTextContent("Dikoreksi");
  expect(toggle).toHaveTextContent("Rp230");
});
