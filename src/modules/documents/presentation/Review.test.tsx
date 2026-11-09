import { createTestSession } from "../../../infrastructure/local/testing/test-session";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import { createTestApplication as createApplication } from "../../../testing/application";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { ToastProvider } from "../../../shared/ui/toast-provider";
import { Review } from "./Review";
// The Node Request constructor requires a Node AbortSignal rather than jsdom's.
beforeEach(() => vi.stubGlobal("AbortController", transferableAbortController().constructor));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function openReview(documentId: string, reviewReturnTo?: string, search = "") {
  const runtime = createLocalRuntime();
  const service = createTestSession(true, false, runtime);
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id/review/:documentId", element: <Review /> },
      { path: "/pengadaan/:id", element: <p>Dokumen vendor</p> },
    ],
    {
      initialEntries: [
        {
          pathname: `/pengadaan/proc-terminal/review/${documentId}`,
          search,
          state: { reviewReturnTo },
        },
      ],
    },
  );
  const application = createApplication(runtime);
  render(
    <ApplicationProviders application={application}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  return { ...service, commands: application.documents.commands, runtime, router };
}
it("renders unavailable document routes without initializing an editor", () => {
  openReview("unknown");
  expect(screen.getByText("Dokumen tidak ditemukan")).toBeInTheDocument();
  expect(screen.queryByLabelText("TKDN jasa (%)")).not.toBeInTheDocument();
});
it("keeps corrections while toggling the review drawer and protects navigation until explicit discard", async () => {
  const service = openReview("doc-21");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  fireEvent.click(screen.getByRole("button", { name: "Tutup nilai" }));
  fireEvent.click(screen.getByRole("button", { name: "Periksa nilai" }));
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("31");
  expect(screen.getByRole("button", { name: "Simpan" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(screen.getByRole("dialog", { name: "Perubahan belum disimpan" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tutup dialog" }));
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("31");
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  fireEvent.click(screen.getByRole("button", { name: "Buang perubahan" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  expect(service.getState().documents[0].reviewed?.tkdn_jasa).toBe("0.3");
});

it("saves corrected values and keeps them confirmed", async () => {
  const service = openReview("doc-21");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  expect(screen.queryByRole("button", { name: "Simpan perubahan" })).not.toBeInTheDocument();
  expect(service.getState().documents[0].revision).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(service.getState().documents[0].reviewed?.tkdn_jasa).toBe("0.31"));
  expect(service.getState().documents[0].status).toBe("CONFIRMED");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("keeps invalid corrections on screen and never confirms a rejected save", async () => {
  const service = openReview("doc-21");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "101" } });
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("101");
  expect(service.getState().documents[0].status).toBe("REVIEW_REQUIRED");
  expect(service.getState().documents[0].revision).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(screen.getByRole("dialog", { name: "Perubahan belum disimpan" })).toBeInTheDocument();
});
it("keeps old pairing URLs on the offer spreadsheet", async () => {
  openReview("doc-24", undefined, "?view=pairs");
  expect(await screen.findByRole("heading", { name: "Penawaran Harga" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Kelompok harga yang digunakan")).not.toBeInTheDocument();
});
it("shows A5 warnings on the screen and records them when the Evaluator leaves", async () => {
  const service = openReview("doc-22");
  expect(screen.getByRole("note")).toHaveTextContent("Periksa kembali TKDN jasa");
  expect(screen.queryByRole("checkbox", { name: /Saya telah memeriksa/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  await waitFor(() =>
    expect(service.getState().documents.find((d) => d.id === "doc-22")!.status).toBe("CONFIRMED"),
  );
  expect(service.getState().documents.find((d) => d.id === "doc-22")!.acknowledged).toBe(true);
});
it("confirms only after leaving, and only once", async () => {
  const service = openReview("doc-21");
  const events = () => service.getState().events.filter((e) => e.type === "CONFIRMED").length;
  const before = events();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(service.getState().documents[0].status).toBe("REVIEW_REQUIRED");
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  await waitFor(() => expect(service.getState().documents[0].status).toBe("CONFIRMED"));
  expect(events()).toBe(before + 1);
  await act(() => service.router.navigate("/pengadaan/proc-terminal/review/doc-21"));
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(events()).toBe(before + 1);
});
it("tells the Evaluator when a document stays a draft on leaving", async () => {
  const service = openReview("doc-21");
  vi.spyOn(service.commands, "confirmOnExit").mockResolvedValue("unresolved");
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("masih ada nilai yang belum tersedia");
  expect(service.getState().documents[0].status).toBe("REVIEW_REQUIRED");
});
it("does not confirm from a development remount", async () => {
  const runtime = createLocalRuntime();
  const service = createTestSession(true, false, runtime);
  const router = createMemoryRouter(
    [{ path: "/pengadaan/:id/review/:documentId", element: <Review /> }],
    { initialEntries: ["/pengadaan/proc-terminal/review/doc-21"] },
  );
  render(
    <StrictMode>
      <ApplicationProviders application={createApplication(runtime)}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ApplicationProviders>
    </StrictMode>,
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(service.getState().documents.find((d) => d.id === "doc-21")!.status).toBe(
    "REVIEW_REQUIRED",
  );
});
it("shows loading during save and lets a failed save retry", async () => {
  const service = openReview("doc-21");
  const save = service.commands.saveReview;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const saveSpy = vi
    .spyOn(service.commands, "saveReview")
    .mockImplementationOnce(async () => {
      await pending;
      throw new Error("Penyimpanan gagal; coba lagi.");
    })
    .mockImplementation(save);
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  expect(await screen.findByRole("button", { name: "Menyimpan…" })).toBeDisabled();
  release();
  expect(await screen.findByRole("alert")).toHaveTextContent("Penyimpanan gagal; coba lagi.");
  expect(service.getState().documents[0].status).not.toBe("CONFIRMED");
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(service.getState().documents[0].status).toBe("CONFIRMED"));
  expect(saveSpy).toHaveBeenCalledTimes(2);
});

it.each([
  ["doc-21", "Form A5"],
  ["doc-24", "Penawaran Harga"],
])(
  "keeps %s until explicit deletion and preserves the other vendor documents",
  async (id, label) => {
    const service = openReview(id);
    const before = service.runtime.documents.queries.getSnapshot();
    fireEvent.click(screen.getByRole("button", { name: `Hapus ${label}` }));
    expect(service.runtime.documents.queries.getSnapshot()).toBe(before);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: `Hapus ${label}?` })).getByRole("button", {
        name: "Batal",
      }),
    );
    expect(service.runtime.documents.queries.getSnapshot()).toBe(before);
    if (id === "doc-21")
      fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
    fireEvent.click(screen.getByRole("button", { name: `Hapus ${label}` }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: `Hapus ${label}?` })).getByRole("button", {
        name: `Hapus ${label}`,
      }),
    );
    expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
    expect(
      service.runtime.documents.queries.getSnapshot().documents.find((d) => d.id === id)?.removedAt,
    ).toBeTruthy();
    expect(
      service.runtime.documents.queries.getSnapshot().documents.filter((d) => d.id !== id),
    ).toEqual(before.documents.filter((d) => d.id !== id));
    expect(
      screen.queryByRole("dialog", { name: "Perubahan belum disimpan" }),
    ).not.toBeInTheDocument();
  },
);

it("retains a failed deletion dialog and draft until retry succeeds", async () => {
  const service = openReview("doc-21");
  const before = service.runtime.documents.queries.getSnapshot();
  const remove = vi
    .spyOn(service.commands, "removeVendorDocument")
    .mockRejectedValueOnce(new Error("Data telah berubah. Buka kembali versi terbaru."));
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  fireEvent.click(screen.getByRole("button", { name: "Hapus Form A5" }));
  const dialog = () => within(screen.getByRole("dialog", { name: "Hapus Form A5?" }));
  fireEvent.click(dialog().getByRole("button", { name: "Hapus Form A5" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Data telah berubah");
  expect(service.runtime.documents.queries.getSnapshot()).toBe(before);
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("31");
  fireEvent.click(dialog().getByRole("button", { name: "Hapus Form A5" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  expect(remove).toHaveBeenCalledTimes(2);
});

it.each([
  [
    "/pengadaan/proc-terminal?tab=hea&hasil=result-33",
    "/pengadaan/proc-terminal?tab=hea&hasil=result-33",
  ],
  ["https://example.com?tab=hea", "/pengadaan/proc-terminal?tab=ringkasan&vendor=vendor-nusa"],
])(
  "returns to the evaluation origin and rejects unrelated destinations: %s",
  async (origin, expected) => {
    const { router } = openReview("doc-21", origin);
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
    await screen.findByText("Dokumen vendor");
    expect(router.state.location.pathname + router.state.location.search).toBe(expected);
  },
);
