import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { IntakeConflict } from "../../domain/intake";
import { A5ConflictDialog } from "./A5ConflictDialog";

afterEach(cleanup);

const conflict = {
  key: "vendor-a",
  name: "PT Contoh Satu",
  items: [
    { id: "item-1", source: { name: "a5-satu.pdf" } },
    { id: "item-2", source: { name: "a5-satu-revisi.pdf" } },
  ],
} as unknown as IntakeConflict;

it("keeps the dialog open with the reason when the batch refuses the choice", () => {
  const onClose = vi.fn();
  const onResolve = vi.fn(() => {
    throw new Error("Pilihan konflik tidak valid.");
  });
  render(<A5ConflictDialog open conflicts={[conflict]} onClose={onClose} onResolve={onResolve} />);
  const dialog = within(screen.getByRole("dialog", { name: "Pilih Form A5 yang digunakan" }));
  fireEvent.click(dialog.getByRole("radio", { name: /a5-satu-revisi\.pdf/ }));
  fireEvent.click(dialog.getByRole("button", { name: "Gunakan pilihan" }));

  expect(dialog.getByRole("alert")).toHaveTextContent("Pilihan konflik tidak valid.");
  expect(onClose).not.toHaveBeenCalled();

  // Another choice clears the old reason.
  fireEvent.click(dialog.getByRole("radio", { name: /a5-satu\.pdf/ }));
  expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
});

it("closes once every choice is accepted", () => {
  const onClose = vi.fn();
  const onResolve = vi.fn();
  render(<A5ConflictDialog open conflicts={[conflict]} onClose={onClose} onResolve={onResolve} />);
  fireEvent.click(screen.getByRole("radio", { name: /a5-satu\.pdf/ }));
  fireEvent.click(screen.getByRole("button", { name: "Gunakan pilihan" }));
  expect(onResolve).toHaveBeenCalledWith("vendor-a", "item-1");
  expect(onClose).toHaveBeenCalledTimes(1);
});
