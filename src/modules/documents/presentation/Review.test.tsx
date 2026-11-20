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
const PROCUREMENT = "proc-dermaga";
type Runtime = ReturnType<typeof createLocalRuntime>;
// The Form A5 and Penawaran of PT Karang Bahari Wiratama, still waiting for review.
const documentId = (runtime: Runtime, kind: "FORM_A5" | "OFFER") =>
  runtime.documents.queries
    .getSnapshot()
    .documents.find(
      (d) =>
        d.procurementId === PROCUREMENT && d.vendorId === "vendor-karang-bahari" && d.kind === kind,
    )!.id;
function openReview(
  document: "FORM_A5" | "OFFER" | "unknown",
  reviewReturnTo?: string,
  search = "",
  runtime = createLocalRuntime(true, true),
) {
  const service = createTestSession(true, true, runtime);
  const id = document === "unknown" ? document : documentId(runtime, document);
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id/review/:documentId", element: <Review /> },
      { path: "/pengadaan/:id", element: <p>Dokumen vendor</p> },
    ],
    {
      initialEntries: [
        {
          pathname: `/pengadaan/${PROCUREMENT}/review/${id}`,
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
  const current = () => service.getState().documents.find((d) => d.id === id)!;
  return { ...service, commands: application.documents.commands, runtime, router, id, current };
}
/** Leaves an unconfirmed upload through the dialog that asks to keep it or discard it. */
async function leave(choice: "Simpan sebagai draf" | "Buang") {
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  const dialog = await screen.findByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  fireEvent.click(within(dialog).getByRole("button", { name: choice }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
}
it("renders unavailable document routes without initializing an editor", () => {
  openReview("unknown");
  expect(screen.getByText("Dokumen tidak ditemukan")).toBeInTheDocument();
  expect(screen.queryByLabelText("TKDN jasa (%)")).not.toBeInTheDocument();
});
it("keeps corrections while toggling the review drawer and protects navigation until explicit discard", async () => {
  const service = openReview("FORM_A5");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  fireEvent.click(screen.getByRole("button", { name: "Tutup nilai" }));
  fireEvent.click(screen.getByRole("button", { name: "Periksa nilai" }));
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("31");
  expect(screen.getByRole("button", { name: "Simpan" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(
    await screen.findByRole("dialog", { name: "Simpan sebagai draf atau buang?" }),
  ).toHaveTextContent("belum dikonfirmasi");
  fireEvent.click(screen.getByRole("button", { name: "Kembali memeriksa" }));
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("31");
  // A draft keeps the typed figure, still waiting for confirmation.
  await leave("Simpan sebagai draf");
  expect(service.current().reviewed?.tkdn_jasa).toBe("0.31");
  expect(service.current().status).toBe("REVIEW_REQUIRED");
});
it("keeps an upload as a draft without figures that are not all filled", async () => {
  const service = openReview("FORM_A5");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "" } });
  await leave("Simpan sebagai draf");
  expect(
    await screen.findByText("Disimpan sebagai draf tanpa angka yang belum lengkap."),
  ).toBeInTheDocument();
  expect(service.current().reviewed?.tkdn_jasa).toBe("0.412");
  expect(service.current().revision).toBe(1);
});
it("asks about unsaved corrections only once the Form A5 is confirmed", async () => {
  const service = openReview("FORM_A5");
  fireEvent.click(screen.getByRole("button", { name: "Konfirmasi" }));
  await waitFor(() => expect(service.current().status).toBe("CONFIRMED"));
  expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(screen.getByRole("dialog", { name: "Perubahan belum disimpan" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buang perubahan" }));
  expect(await screen.findByText("Dokumen vendor")).toBeInTheDocument();
  expect(service.current().reviewed?.tkdn_jasa).toBe("0.412");
});

it("saves corrected values and keeps them confirmed", async () => {
  const service = openReview("FORM_A5");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "31" } });
  expect(screen.queryByRole("button", { name: "Simpan perubahan" })).not.toBeInTheDocument();
  expect(service.current().revision).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(service.current().reviewed?.tkdn_jasa).toBe("0.31"));
  expect(service.current().status).toBe("CONFIRMED");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("keeps invalid corrections on screen and never confirms a rejected save", async () => {
  const service = openReview("FORM_A5");
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "101" } });
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByLabelText("TKDN jasa (%)")).toHaveValue("101");
  expect(service.current().status).toBe("REVIEW_REQUIRED");
  expect(service.current().revision).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  const dialog = await screen.findByRole("dialog", { name: "Simpan sebagai draf atau buang?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Simpan sebagai draf" }));
  expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText("Dokumen vendor")).not.toBeInTheDocument();
  expect(service.current().revision).toBe(1);
});
it("shows a failed Simpan from the leave dialog inside that dialog", async () => {
  const service = openReview("FORM_A5");
  fireEvent.click(screen.getByRole("button", { name: "Konfirmasi" }));
  await waitFor(() => expect(service.current().status).toBe("CONFIRMED"));
  fireEvent.change(screen.getByLabelText("TKDN jasa (%)"), { target: { value: "101" } });
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  const dialog = within(screen.getByRole("dialog", { name: "Perubahan belum disimpan" }));
  expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(/\S/);
  expect(screen.getByRole("dialog", { name: "Perubahan belum disimpan" })).toBeInTheDocument();
  // Closed and opened again, the dialog starts without the old failure.
  fireEvent.click(dialog.getByRole("button", { name: "Tutup dialog" }));
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke pengadaan" }));
  expect(
    within(screen.getByRole("dialog", { name: "Perubahan belum disimpan" })).queryByRole("alert"),
  ).not.toBeInTheDocument();
});
it("keeps old pairing URLs on the offer spreadsheet", async () => {
  openReview("OFFER", undefined, "?view=pairs");
  expect(await screen.findByRole("heading", { name: "Rincian Penawaran" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Kelompok harga yang digunakan")).not.toBeInTheDocument();
});
it("shows A5 warnings on the screen and leaves them for confirmation when kept as a draft", async () => {
  // A Komponen Biaya line read Rp6 above its print leaves the printed totals off.
  const runtime = createLocalRuntime(true, true);
  const setup = createTestSession(true, true, runtime);
  const misread = setup.getState().documents.find((d) => d.id === documentId(runtime, "FORM_A5"))!;
  const table = misread.reviewed!.komponen_biaya!;
  const [first, ...goods] = table.goods;
  await setup.reviewDocument(
    misread.id,
    {
      ...misread.reviewed!,
      komponen_biaya: {
        ...table,
        goods: [{ ...first, domestic: String(BigInt(first.domestic) + 6n) }, ...goods],
      },
    },
    misread.revision,
  );
  const service = openReview("FORM_A5", undefined, "", runtime);
  expect(screen.getByRole("note")).toHaveTextContent(
    "Jumlah Nilai Penawaran: tercetak Rp4.351.454.000, hasil hitung Rp4.351.454.006.",
  );
  expect(screen.queryByRole("checkbox", { name: /Saya telah memeriksa/ })).toBeNull();
  await leave("Simpan sebagai draf");
  expect(service.current().status).toBe("REVIEW_REQUIRED");
  expect(service.current().acknowledged).toBe(false);
});
it("never confirms on leaving: a draft stays to review and a discarded upload is gone", async () => {
  const service = openReview("FORM_A5");
  const events = () => service.getState().events.filter((e) => e.type === "CONFIRMED").length;
  const before = events();
  await leave("Simpan sebagai draf");
  expect(service.current().status).toBe("REVIEW_REQUIRED");
  expect(events()).toBe(before);
  await act(() => service.router.navigate(`/pengadaan/${PROCUREMENT}/review/${service.id}`));
  await leave("Buang");
  expect(service.getState().documents.find((d) => d.id === service.id)).toBeUndefined();
  expect(service.getState().events[0]!.summary).toMatch(/dibuang$/);
  expect(events()).toBe(before);
});
it("does not confirm from a development remount", async () => {
  const runtime = createLocalRuntime(true, true);
  const service = createTestSession(true, true, runtime);
  const id = documentId(runtime, "FORM_A5");
  const router = createMemoryRouter(
    [{ path: "/pengadaan/:id/review/:documentId", element: <Review /> }],
    { initialEntries: [`/pengadaan/${PROCUREMENT}/review/${id}`] },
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
  expect(service.getState().documents.find((d) => d.id === id)!.status).toBe("REVIEW_REQUIRED");
});
it("shows loading during save and lets a failed save retry", async () => {
  const service = openReview("FORM_A5");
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
  expect(service.current().status).not.toBe("CONFIRMED");
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(service.current().status).toBe("CONFIRMED"));
  expect(saveSpy).toHaveBeenCalledTimes(2);
});

it.each([
  ["Form A5", "FORM_A5"],
  ["Rincian Penawaran", "OFFER"],
] as const)(
  "keeps %s until explicit deletion and preserves the other vendor documents",
  async (label, kind) => {
    const service = openReview(kind);
    const id = service.id;
    const before = service.runtime.documents.queries.getSnapshot();
    fireEvent.click(screen.getByRole("button", { name: `Hapus ${label}` }));
    expect(service.runtime.documents.queries.getSnapshot()).toBe(before);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: `Hapus ${label}?` })).getByRole("button", {
        name: "Batal",
      }),
    );
    expect(service.runtime.documents.queries.getSnapshot()).toBe(before);
    if (kind === "FORM_A5")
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
  const service = openReview("FORM_A5");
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
    "/pengadaan/proc-dermaga?tab=hea&hasil=result-33",
    "/pengadaan/proc-dermaga?tab=hea&hasil=result-33",
  ],
  [
    "https://example.com?tab=hea",
    "/pengadaan/proc-dermaga?tab=ringkasan&vendor=vendor-karang-bahari",
  ],
])(
  "returns to the evaluation origin and rejects unrelated destinations: %s",
  async (origin, expected) => {
    const { router } = openReview("FORM_A5", origin);
    await leave("Simpan sebagai draf");
    expect(router.state.location.pathname + router.state.location.search).toBe(expected);
  },
);
