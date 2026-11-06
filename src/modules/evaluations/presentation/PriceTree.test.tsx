import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { ResultRow } from "../domain/models";
import { PriceTree } from "./PriceTree";

const rows: ResultRow[] = [
  { number: "I", description: "PEKERJAAN PERSIAPAN", level: 0, group: true },
  {
    number: "1.1",
    description: "Mobilisasi",
    level: 1,
    category: "SERVICE",
    classification: "TIMPANG",
    percentageAgainstOE: "1.5",
    unit: "Ls",
    oe: "1000000",
    offer: "1500000",
  },
  { description: "Catatan mobilisasi", level: 2, group: true },
  { number: "II", description: "PEKERJAAN SIPIL", level: 0, group: true },
  { number: "2.1", description: "Pondasi", level: 1, group: true },
  {
    number: "2.1.1",
    description: "Galian tanah",
    level: 2,
    category: "SERVICE",
    classification: "TIDAK_TIMPANG",
    percentageAgainstOE: "0.5",
    unit: "m3",
    oe: "200000",
    offer: "100000",
  },
];

// jsdom has no PointerEvent; the component tells mouse from touch by pointerType.
class TestPointerEvent extends MouseEvent {
  readonly pointerType: string;
  constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}
beforeAll(() => vi.stubGlobal("PointerEvent", TestPointerEvent));
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

it("starts folded at the Bab level and opens or folds every branch from one button", () => {
  render(<PriceTree rows={rows} />);
  expect(screen.getByText("PEKERJAAN PERSIAPAN")).toBeInTheDocument();
  expect(screen.queryByText("Mobilisasi")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  expect(screen.getByText("Mobilisasi")).toBeInTheDocument();
  expect(screen.getByText("Catatan mobilisasi")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Ciutkan semua" }));
  expect(screen.queryByText("Mobilisasi")).not.toBeInTheDocument();
});

it("shows unit and prices on mouse hover after a short pause, not on a mouse click", async () => {
  render(<PriceTree rows={rows} />);
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  const badge = within(screen.getByRole("tree")).getByRole("button", { name: "Timpang" });
  fireEvent.pointerEnter(badge, { pointerType: "mouse" });
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  expect(await screen.findByRole("tooltip")).toHaveTextContent("Rp1.500.000");
  fireEvent.pointerLeave(badge, { pointerType: "mouse" });
  await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  fireEvent.pointerDown(badge, { pointerType: "mouse" });
  fireEvent.click(badge);
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("opens the detail with a tap on touch and closes it with a tap elsewhere", () => {
  render(<PriceTree rows={rows} />);
  fireEvent.click(screen.getByRole("button", { name: "Buka semua" }));
  const badge = within(screen.getByRole("tree")).getByRole("button", {
    name: "Tidak timpang",
  });
  fireEvent.pointerDown(badge, { pointerType: "touch" });
  fireEvent.click(badge);
  expect(screen.getByRole("tooltip")).toHaveTextContent("Rp100.000");
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("finds a Kelompok by its title and shows everything inside it", () => {
  render(<PriceTree rows={rows} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Cari item" }), {
    target: { value: "pondasi" },
  });
  expect(screen.getByText("Galian tanah")).toBeInTheDocument();
  expect(screen.queryByText("Mobilisasi")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Cari item" }), {
    target: { value: "tidak ada" },
  });
  expect(screen.getByText("Tidak ada item yang cocok.")).toBeInTheDocument();
});
