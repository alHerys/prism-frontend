import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { UnreadableLeftDialog } from "./UnreadableLeftDialog";

afterEach(cleanup);

function dialog(names: string[]) {
  const actions = { onSkip: vi.fn(), onDraft: vi.fn(), onStay: vi.fn() };
  render(<UnreadableLeftDialog open names={names} {...actions} />);
  return actions;
}

it("names the one file that could not be read and skips it on Lewati dan selesai", () => {
  const { onSkip } = dialog(["OE.xlsx"]);
  expect(screen.getByRole("dialog", { name: "OE.xlsx belum bisa dibaca" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /Buang semua|Simpan semua/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Lewati dan selesai" }));
  expect(onSkip).toHaveBeenCalledTimes(1);
});

it("counts several files and still lets the Evaluator keep them for later", () => {
  const { onDraft, onStay } = dialog(["OE.xlsx", "Penawaran.xlsx"]);
  expect(screen.getByRole("dialog", { name: "2 berkas belum bisa dibaca" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Simpan sebagai draf" }));
  expect(onDraft).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Kembali memeriksa" }));
  expect(onStay).toHaveBeenCalledTimes(1);
});
