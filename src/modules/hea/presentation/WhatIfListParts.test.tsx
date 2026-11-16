import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { BlockedStatus } from "./WhatIfListParts";
import type { WhatIfRow } from "./useWhatIfList";

afterEach(cleanup);

const row = (status: WhatIfRow["status"]): WhatIfRow => ({
  procurement: {
    id: "proc",
    name: "Pengadaan Uji",
    number: "PRC-1",
    functionName: "HSSE Kalimantan",
    category: "Barang/Jasa",
  } as WhatIfRow["procurement"],
  status,
  count: 0,
  matches: [],
});

it("names why a Pengadaan cannot be simulated yet", () => {
  render(
    <>
      <BlockedStatus row={row("none")} />
      <BlockedStatus row={row("partial")} />
    </>,
  );
  expect(screen.getByText("Belum ada Hasil Evaluasi HEA")).toBeInTheDocument();
  expect(screen.getByText("Peringkat Parsial")).toBeInTheDocument();
});
