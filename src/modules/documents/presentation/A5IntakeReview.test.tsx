import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../testing/application";
import { ToastProvider } from "../../../shared/ui/toast-provider";
import type { A5ExtractionPort } from "../application/intake-ports";
import type { A5Candidate } from "../domain/intake";
import { A5IntakeReview } from "./A5IntakeReview";

// The Node Request constructor requires a Node AbortSignal rather than jsdom's.
beforeEach(() => {
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  URL.createObjectURL ??= () => "blob:a5";
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PROCUREMENT = "proc-dermaga";
const values = { hpb: "1000", hpj: "300", knb: "25", tkdn_barang: "0.4", tkdn_jasa: "0.3" };
const pdf = (name: string) => {
  const bytes = new TextEncoder().encode(`%PDF-1.4 ${name}`);
  return { name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer as ArrayBuffer };
};

/** The Form A5 review of `names`, read by an extractor the test answers by hand. */
async function openIntake(names: string[], { holdPublish = false } = {}) {
  const waiting: { sha256: string; resolve: (candidate: A5Candidate) => void }[] = [];
  const extraction: A5ExtractionPort = {
    cancel: () => {},
    extract: (file) =>
      new Promise<A5Candidate>((resolve) => {
        void (async () => {
          const bytes = await file.arrayBuffer();
          const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
          waiting.push({ sha256: hash, resolve });
        })();
      }),
  };
  /** Lets a held "Konfirmasi" finish. */
  let releasePublish = () => {};
  const runtime = createLocalRuntime(true, true, extraction, (services) => {
    if (!holdPublish) return services;
    const publish = services.intake.publication.publish;
    services.intake.publication.publish = async (...args) => {
      await new Promise<void>((resolve) => (releasePublish = resolve));
      return publish(...args);
    };
    return services;
  });
  const application = createTestApplication(runtime);
  const batchId = await application.intake.commands.start(PROCUREMENT, names.map(pdf));
  const router = createMemoryRouter(
    [
      { path: "/pengadaan/:id/impor-a5/:batchId", element: <A5IntakeReview /> },
      { path: "/pengadaan/:id", element: <p>Halaman pengadaan</p> },
    ],
    { initialEntries: [`/pengadaan/${PROCUREMENT}/impor-a5/${batchId}`] },
  );
  render(
    <ApplicationProviders application={application}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ApplicationProviders>,
  );
  /** Answers the reading of the `index`th file started. */
  const finish = async (index: number, vendorName: string, warnings: string[] = []) => {
    await waitFor(() => expect(waiting[index]).toBeDefined());
    waiting[index]!.resolve({
      sha256: waiting[index]!.sha256,
      vendorName,
      values: { ...values },
      sources: [],
      warnings,
    });
  };
  return { finish, releasePublish: () => releasePublish() };
}

it("shows the reading steps of the PDF, without Lewati dokumen while it is read", async () => {
  await openIntake(["a.pdf", "b.pdf", "c.pdf"]);
  const steps = await screen.findByRole("list", { name: "Langkah membaca" });
  expect(within(steps).getByText("Berkas diterima")).toBeInTheDocument();
  expect(within(steps).getByText("Membaca isi PDF").closest("li")).toHaveAttribute(
    "aria-current",
    "step",
  );
  expect(within(steps).getByText("Mengenali vendor & nilai")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lewati dokumen" })).not.toBeInTheDocument();
  // Two PDFs are read at once; the third waits its turn.
  fireEvent.click(screen.getByRole("tab", { name: /c\.pdf/ }));
  await waitFor(() =>
    expect(
      within(screen.getByRole("list", { name: "Langkah membaca" })).getByText("Menunggu giliran"),
    ).toBeInTheDocument(),
  );
});

it("Selesai offers Simpan semua, which confirms what needs no look and stays for the rest", async () => {
  const { finish } = await openIntake(["a.pdf", "b.pdf"]);
  await finish(0, "PT Arunika");
  await finish(1, "PT Bahari", ["Periksa TKDN"]);
  await screen.findByLabelText("Nama vendor");
  fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
  const dialog = await screen.findByRole("dialog", { name: "2 Form A5 belum dikonfirmasi" });
  expect(within(dialog).getByRole("button", { name: /Buang semua/ })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Simpan sebagai draf" })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Simpan semua" }));
  expect(await screen.findByText("1 Form A5 perlu diperiksa sendiri.")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.queryByText("Halaman pengadaan")).not.toBeInTheDocument();
});

it("Simpan semua leaves for the Pengadaan once every Form A5 is confirmed", async () => {
  const { finish } = await openIntake(["a.pdf", "b.pdf"]);
  await finish(0, "PT Arunika");
  await finish(1, "PT Bahari");
  await screen.findByLabelText("Nama vendor");
  fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
  const dialog = await screen.findByRole("dialog", { name: "2 Form A5 belum dikonfirmasi" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Simpan semua" }));
  expect(await screen.findByText("Halaman pengadaan")).toBeInTheDocument();
});

it("Konfirmasi shows the saving steps in its dialog until the Form A5 is saved", async () => {
  const { finish, releasePublish } = await openIntake(["a.pdf"], { holdPublish: true });
  await finish(0, "CV. Cakar Langit");
  fireEvent.click(await screen.findByRole("button", { name: "Konfirmasi vendor & data" }));
  const dialog = await screen.findByRole("dialog", { name: "Konfirmasi vendor & data" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Konfirmasi" }));
  const steps = await within(dialog).findByRole("list", { name: "Langkah konfirmasi" });
  expect(within(steps).getByText("Memeriksa nilai").closest("li")).toHaveAttribute(
    "data-state",
    "DONE",
  );
  expect(within(steps).getByText("Menyimpan Form A5").closest("li")).toHaveAttribute(
    "aria-current",
    "step",
  );
  expect(within(steps).getByText("Menambahkan vendor")).toBeInTheDocument();
  expect(within(dialog).getByText("a.pdf")).toBeInTheDocument();
  expect(within(dialog).queryByRole("button")).not.toBeInTheDocument();
  releasePublish();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});
