import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FolderLinkCardView } from "./FolderLinkCardView";

afterEach(cleanup);

const linked = {
  name: "Perbaikan Dermaga",
  url: "https://drive.google.com/drive/folders/f",
  takenAt: "2026-11-19T03:12:00.000Z",
  files: 3,
};
function card(resume?: { folder: string; done: number; total: number }) {
  const handlers = {
    onResume: vi.fn(),
    onEdit: vi.fn(),
    onCheck: vi.fn(),
    onRecheck: vi.fn(),
    onCancel: vi.fn(),
    onChangeLink: vi.fn(),
    onKeep: vi.fn(),
    onDiscard: vi.fn(),
  };
  render(
    <FolderLinkCardView
      state={{ procurementId: "proc", link: "", phase: "idle" }}
      linked={linked}
      resume={resume}
      {...handlers}
    />,
  );
  return handlers;
}

it("offers Lanjutkan review instead of Periksa lagi while the review batch is unfinished", () => {
  const handlers = card({ folder: "Perbaikan Dermaga", done: 1, total: 3 });
  expect(screen.getByText("Diambil 19 Nov 2026, 10.12 · 3 berkas")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Periksa lagi" })).not.toBeInTheDocument();
  const [resume, ...others] = screen.getAllByRole("button", { name: "Lanjutkan review" });
  expect(others).toEqual([]);
  fireEvent.click(resume);
  expect(handlers.onResume).toHaveBeenCalledTimes(1);
  // The folder stays until that review is done.
  expect(screen.getByRole("button", { name: "Ganti link" })).toBeDisabled();
});

it("offers Periksa lagi once the review batch is finished", () => {
  const handlers = card();
  expect(screen.getByRole("button", { name: "Ganti link" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Lanjutkan review" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Periksa lagi" }));
  expect(handlers.onRecheck).toHaveBeenCalledTimes(1);
});
