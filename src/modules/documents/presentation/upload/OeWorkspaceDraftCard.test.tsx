import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../../shared/ui/toast-provider";
import { OeWorkspaceDraftCard } from "./OeWorkspaceDraftCard";

afterEach(cleanup);

function card(discard: () => Promise<void>) {
  render(
    <MemoryRouter>
      <ToastProvider>
        <OeWorkspaceDraftCard workspace={{ to: "/bank/workspace/p", drafting: true, discard }} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

// Hery, 5 December 2026: a Draft started in OE Workspace can be removed from the OE card, so
// the Evaluator can upload an OE of their own.
it("removes the Draft only after Hapus draft is confirmed", async () => {
  const discard = vi.fn(async () => undefined);
  card(discard);
  expect(screen.getByRole("link", { name: "Lanjutkan" })).toHaveAttribute(
    "href",
    "/bank/workspace/p",
  );
  fireEvent.click(screen.getByRole("button", { name: "Hapus draft" }));
  const dialog = screen.getByRole("dialog", { name: "Hapus draft OE?" });
  expect(discard).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Hapus draft" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(discard).toHaveBeenCalledTimes(1);
});

it("keeps the dialog open with the reason when the Draft cannot be removed", async () => {
  card(() => Promise.reject(new Error("OE telah berubah.")));
  fireEvent.click(screen.getByRole("button", { name: "Hapus draft" }));
  const dialog = screen.getByRole("dialog", { name: "Hapus draft OE?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Hapus draft" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("OE telah berubah.");
});
