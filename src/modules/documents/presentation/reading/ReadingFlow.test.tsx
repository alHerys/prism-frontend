import { transferableAbortController } from "node:util";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useBlocker,
  useLocation,
  useNavigate,
} from "react-router";
import type { NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../../../infrastructure/local/runtime";
import { createTestApplication } from "../../../../testing/application";
import { ApplicationProviders } from "../../../../app/providers/ApplicationProviders";
import { ToastProvider } from "../../../../shared/ui/toast-provider";
import { DomainError } from "../../../../shared/kernel/validation";
import { SPREADSHEET_NOT_READ } from "../../application/spreadsheet-ports";
import type { PreparedSpreadsheet, ReadingWatch } from "../../application/spreadsheet-ports";
import type { DocumentRecord } from "../../domain/models";
import { UploadPanel } from "../UploadPanel";
import { VendorDocumentDialog } from "../VendorDocumentDialog";
import type { Vendor } from "../../../procurement/domain/models";
import { SpreadsheetReadingsProvider, useReadings } from "./SpreadsheetReadingsProvider";
import type { Readings } from "./readings";

beforeEach(() => {
  // The data router's Request needs a Node AbortSignal rather than jsdom's.
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const table = (name: string) => ({ id: name, name, rows: [], warnings: [] });
const prepared = (...sheets: string[]) =>
  ({
    id: "oe-source-9",
    name: "OE-Gudang.xlsx",
    sheets: sheets.map((name) => ({ id: name, name, rows: 0, table: table(name) })),
    sheetId: sheets[0],
  }) as unknown as PreparedSpreadsheet;

/** One call of `prepare`, which the test answers. */
interface Call {
  file: File;
  watch: ReadingWatch;
  resolve: (value: PreparedSpreadsheet) => void;
  reject: (error: unknown) => void;
}

/** A page with unsaved work: leaving it asks first. */
function UnsavedPage() {
  const blocker = useBlocker(true);
  return blocker.state === "blocked" ? (
    <div role="dialog" aria-label="Perubahan belum disimpan">
      <button type="button" onClick={() => blocker.reset()}>
        Tetap di sini
      </button>
      <button type="button" onClick={() => blocker.proceed()}>
        Tinggalkan
      </button>
    </div>
  ) : (
    <p>Halaman dengan perubahan</p>
  );
}

/** PRISM at the card of a new Pengadaan, or of a `seeded` one with its OE. */
async function setup(seeded?: string) {
  const runtime = createLocalRuntime(true, true);
  const application = createTestApplication(runtime);
  const procurement = seeded
    ? { id: seeded }
    : await runtime.procurement.gateway.createProcurement({
        name: "Gudang Uji",
        functionName: "Asset Operation Kalimantan",
        category: "Jasa",
      });
  const commands = application.documents.commands;
  commands.readsSpreadsheetsWithSteps = true;
  const calls: Call[] = [];
  const reading: typeof commands.prepareOwnerEstimate = (file, progress, watch) => {
    progress("Membaca berkas");
    return new Promise((resolve, reject) =>
      calls.push({ file: file as File, watch: watch!, resolve, reject }),
    );
  };
  const prepare = vi.spyOn(commands, "prepareOwnerEstimate").mockImplementation(reading);
  const publish = vi
    .spyOn(commands, "publishOwnerEstimate")
    .mockResolvedValue({ id: "doc-9", procurementId: procurement.id } as DocumentRecord);
  const release = vi.spyOn(commands, "releaseOwnerEstimate");
  vi.spyOn(commands, "prepareOfferSpreadsheet").mockImplementation(reading);
  const publishOffer = vi
    .spyOn(commands, "publishOfferSpreadsheet")
    .mockResolvedValue({ id: "doc-10", procurementId: procurement.id } as DocumentRecord);
  const vendor = { id: "vendor-1", procurementId: procurement.id, name: "PT Bahari" } as Vendor;
  const page = {
    navigate: undefined as unknown as NavigateFunction,
    path: "",
    readings: undefined as unknown as Readings,
  };
  function Probe() {
    page.navigate = useNavigate();
    page.path = useLocation().pathname;
    page.readings = useReadings()!;
    return null;
  }
  const card = `/pengadaan/${procurement.id}`;
  const router = createMemoryRouter(
    [
      {
        element: (
          <ApplicationProviders application={application}>
            <ToastProvider>
              <SpreadsheetReadingsProvider>
                <Probe />
                <Outlet />
              </SpreadsheetReadingsProvider>
            </ToastProvider>
          </ApplicationProviders>
        ),
        children: [
          {
            path: "/pengadaan/:id",
            element: <UploadPanel procurementId={procurement.id} scope="procurement" />,
          },
          {
            path: "/pengadaan/:id/vendor",
            element: <VendorDocumentDialog vendor={vendor} documents={[]} onClose={vi.fn()} />,
          },
          { path: "/pengadaan/:id/review/:documentId", element: <p>Halaman review</p> },
          { path: "/bantuan", element: <p>Halaman lain</p> },
          { path: "/belum-disimpan", element: <UnsavedPage /> },
        ],
      },
    ],
    { initialEntries: [card] },
  );
  render(<RouterProvider router={router} />);
  const file = new File(["oe"], "OE-Gudang.xlsx");
  const choose = () =>
    fireEvent.change(screen.getByLabelText("Pilih berkas dokumen", { selector: "input" }), {
      target: { files: [file] },
    });
  const go = (path: string) => act(() => void page.navigate(path));
  return {
    commands,
    procurement,
    card,
    calls,
    prepare,
    publish,
    publishOffer,
    release,
    page,
    file,
    choose,
    go,
  };
}

const toastOf = (text: string) => screen.getByText(text).closest(".toast") as HTMLElement;

/** The steps on the card, each as `label: state`. */
const steps = () =>
  within(screen.getByRole("list", { name: "Langkah membaca" }))
    .getAllByRole("listitem")
    .map((step) => `${step.textContent}: ${step.dataset.state}`);

it("shows the reading on the card with the reader's steps and the time left", async () => {
  const { calls, choose, page, card } = await setup();

  choose();

  expect(await screen.findByText("OE-Gudang.xlsx")).toBeVisible();
  expect(page.path).toBe(card);
  expect(steps()).toEqual([
    "Berkas diterima: NOW",
    "Membaca isi sheet: TODO",
    "Mengenali susunan tabel: TODO",
    "Memeriksa hitungan: TODO",
  ]);
  expect(screen.queryByText(/lagi$/)).not.toBeInTheDocument();

  // Assistive tools hear the step under way.
  expect(screen.getByRole("status")).toHaveTextContent("Berkas diterima");

  const [call] = calls;
  act(() => call.watch.onProgress!({ step: "OPEN", done: 0, parts: 3, seconds: 30 }));
  expect(steps()[1]).toBe("Membaca isi sheet: NOW");
  expect(screen.getByRole("status")).toHaveTextContent("Membaca isi sheet");
  expect(screen.getByText(/^sekitar (29|30) detik lagi$/)).toBeVisible();
  act(() => call.watch.onProgress!({ step: "READ", done: 1, parts: 3, seconds: 30 }));
  expect(steps()[2]).toBe("Mengenali susunan tabel (bagian 1 dari 3): NOW");
  act(() => call.watch.onProgress!({ step: "CHECK", done: 3, parts: 3, seconds: 30 }));
  expect(steps()).toEqual([
    "Berkas diterima: DONE",
    "Membaca isi sheet: DONE",
    "Mengenali susunan tabel: DONE",
    "Memeriksa hitungan: NOW",
  ]);
  expect(page.path).toBe(card);
});

it("stops the reading with Batal on the card; nothing is uploaded", async () => {
  const { calls, choose, publish, release } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });

  fireEvent.click(screen.getByRole("button", { name: "Batal" }));

  expect(calls[0].watch.signal!.aborted).toBe(true);
  expect(screen.queryByRole("list", { name: "Langkah membaca" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Pilih berkas dokumen", { selector: "input" })).toBeEnabled();
  // A reading that ends anyway is not used.
  act(() => calls[0].resolve(prepared("RAB")));
  await Promise.resolve();
  expect(publish).not.toHaveBeenCalled();
  expect(release).toHaveBeenCalledWith("oe-source-9");
  expect(screen.queryByText("OE-Gudang.xlsx siap direview.")).not.toBeInTheDocument();
});

it("shows a finished reading on the card and in a notification; Lihat uploads it and opens its review", async () => {
  const { calls, choose, publish, page, card, procurement } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });

  act(() => calls[0].resolve(prepared("RAB")));

  expect(await screen.findByText("Siap direview")).toBeVisible();
  expect(screen.getByText("OE-Gudang.xlsx siap direview.")).toBeVisible();
  expect(page.path).toBe(card);
  expect(publish).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Lihat OE-Gudang.xlsx" }));

  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-9`);
  expect(publish).toHaveBeenCalledWith(
    expect.objectContaining({ pendingId: "oe-source-9", sheetId: "RAB" }),
  );
  expect(
    screen.getByText("Tabel OE selesai dibaca. Periksa datanya sebelum keluar."),
  ).toBeVisible();
});

it("goes on while the Evaluator works elsewhere; Lihat in the notification opens the table choice on the Pengadaan", async () => {
  const { calls, choose, publish, page, card, go, procurement } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });

  go("/bantuan");
  act(() => calls[0].watch.onProgress!({ step: "READ", done: 1, parts: 2, seconds: 30 }));
  go(card);
  expect(steps()[2]).toBe("Mengenali susunan tabel (bagian 1 dari 2): NOW");
  expect(calls[0].watch.signal!.aborted).toBe(false);

  go("/bantuan");
  act(() => calls[0].resolve(prepared("Lampiran", "RAB")));
  await screen.findByText("OE-Gudang.xlsx siap direview.");
  const toast = toastOf("OE-Gudang.xlsx siap direview.");
  expect(publish).not.toHaveBeenCalled();

  fireEvent.click(within(toast).getByRole("button", { name: "Lihat" }));

  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  expect(page.path).toBe(card);
  fireEvent.click(within(choice).getByRole("radio", { name: /RAB/ }));
  fireEvent.click(within(choice).getByRole("button", { name: "Gunakan tabel RAB" }));

  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-9`);
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ sheetId: "RAB" }));
});

it("gives the card back when the table choice is cancelled; nothing is uploaded", async () => {
  const { calls, choose, publish, release } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("Lampiran", "RAB")));
  fireEvent.click(await screen.findByRole("button", { name: "Lihat OE-Gudang.xlsx" }));

  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  fireEvent.click(within(choice).getByRole("button", { name: "Batal" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.queryByText("Siap direview")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Pilih berkas dokumen", { selector: "input" })).toBeEnabled();
  expect(release).toHaveBeenCalledWith("oe-source-9");
  expect(publish).not.toHaveBeenCalled();
});

it("shows a reading that failed on the card with Coba lagi on the same file, and tells of it elsewhere", async () => {
  const { calls, choose, page, card, go, prepare, file } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  go("/bantuan");

  act(() => calls[0].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "OE-Gudang.xlsx: Berkas belum bisa dibaca.",
  );
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Lihat" }));
  await waitFor(() => expect(page.path).toBe(card));
  expect(await screen.findByText("Berkas belum bisa dibaca.")).toBeVisible();
  expect(screen.queryByRole("list", { name: "Langkah membaca" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(prepare.mock.calls[1][0]).toBe(file);
  expect(page.path).toBe(card);
});

it("keeps a file refused before it is sent on the card, without a notification", async () => {
  const { choose, prepare, page, card } = await setup();
  prepare.mockRejectedValueOnce(
    new Error("Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 10 MiB."),
  );

  choose();

  expect(
    await screen.findByText(
      "Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 10 MiB. Pilih berkas kembali untuk mencoba ulang.",
    ),
  ).toBeVisible();
  expect(page.path).toBe(card);
  expect(screen.queryByRole("button", { name: "Coba lagi" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lihat" })).not.toBeInTheDocument();
});

it("offers Coba lagi only for a failure after the file was sent, not for a refused file", async () => {
  const { calls, choose, prepare, file } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });

  act(() =>
    calls[0].reject(
      new DomainError(SPREADSHEET_NOT_READ, "Sesi berakhir. Masuk lagi, lalu ulangi."),
    ),
  );

  expect(
    await screen.findByText("Sesi berakhir. Masuk lagi, lalu ulangi.", { selector: "p" }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  await waitFor(() => expect(prepare).toHaveBeenCalledTimes(2));
  expect(prepare.mock.calls[1][0]).toBe(file);
  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();

  act(() =>
    calls[1].reject(
      new DomainError(
        "DOCUMENT_UNREADABLE",
        "Berkas tidak dapat dibaca. Periksa berkas dan unggah kembali.",
      ),
    ),
  );

  expect(
    await screen.findByText(
      "Berkas tidak dapat dibaca. Periksa berkas dan unggah kembali. Pilih berkas kembali untuk mencoba ulang.",
    ),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Coba lagi" })).not.toBeInTheDocument();
});

it("offers Coba lagi on the card when the table could not be uploaded", async () => {
  const { calls, choose, publish, page, procurement } = await setup();
  publish.mockRejectedValueOnce(new Error("Berkas belum dapat disimpan. Coba lagi."));
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("RAB")));
  fireEvent.click(await screen.findByRole("button", { name: "Lihat OE-Gudang.xlsx" }));

  expect(
    await screen.findByText("Berkas belum dapat disimpan. Coba lagi.", { selector: "p" }),
  ).toBeVisible();
  expect(screen.getByLabelText("Pilih berkas dokumen", { selector: "input" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-9`);
  expect(publish).toHaveBeenCalledTimes(2);
});

it("offers Batalkan on the card when the table could not be uploaded because its Pengadaan changed", async () => {
  const { calls, choose, publish, release } = await setup();
  publish.mockRejectedValueOnce(new Error("Pengadaan tidak ditemukan."));
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("Lampiran", "RAB")));
  fireEvent.click(await screen.findByRole("button", { name: "Lihat OE-Gudang.xlsx" }));
  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  fireEvent.click(within(choice).getByRole("button", { name: "Gunakan tabel Lampiran" }));

  expect(await screen.findByText("Pengadaan tidak ditemukan.", { selector: "p" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Coba lagi" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));

  await waitFor(() =>
    expect(screen.queryByText("Pengadaan tidak ditemukan.")).not.toBeInTheDocument(),
  );
  expect(release).toHaveBeenCalledWith("oe-source-9");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Pilih berkas dokumen", { selector: "input" })).toBeEnabled();
});

/** Starts the reading of a Vendor's Rincian Penawaran, as its card does, from another page. */
function readOffer({ page, procurement }: Awaited<ReturnType<typeof setup>>, name: string) {
  let answer!: { resolve: (value: PreparedSpreadsheet) => void; reject: (error: unknown) => void };
  act(
    () =>
      void page.readings.start({
        slot: { kind: "OFFER", procurementId: procurement.id, vendorId: "vendor-1" },
        file: new File(["penawaran"], name),
        from: "/bantuan",
        prepare: (_, progress) => {
          progress("Membaca berkas");
          return new Promise((resolve, reject) => (answer = { resolve, reject }));
        },
        publish: vi.fn(),
        release: vi.fn(),
        successMessage: "",
      }),
  );
  return answer;
}

/** Picks the OE on its card, then leaves for another page; the reading goes on. */
async function readOEElsewhere(flow: Awaited<ReturnType<typeof setup>>) {
  flow.choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  flow.go("/bantuan");
}

it("sums up readings that end close together in one notification; Lihat opens the first", async () => {
  const flow = await setup();
  await readOEElsewhere(flow);
  const offer = readOffer(flow, "Penawaran-Bahari.xlsx");

  act(() => flow.calls[0].resolve(prepared("Lampiran", "RAB")));
  expect(await screen.findByText("OE-Gudang.xlsx siap direview.")).toBeVisible();
  act(() => offer.resolve(prepared("Penawaran", "Lampiran")));

  await screen.findByText("2 berkas siap direview.");
  expect(screen.queryByText("OE-Gudang.xlsx siap direview.")).not.toBeInTheDocument();
  fireEvent.click(
    within(toastOf("2 berkas siap direview.")).getByRole("button", { name: "Lihat" }),
  );
  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  expect(within(choice).getByRole("radio", { name: /RAB/ })).toBeInTheDocument();
  expect(flow.page.path).toBe(flow.card);
});

it("tells only of readings that ended since the notification was closed", async () => {
  const flow = await setup();
  await readOEElsewhere(flow);
  const offer = readOffer(flow, "Penawaran-Bahari.xlsx");

  act(() => flow.calls[0].resolve(prepared("Lampiran", "RAB")));
  await screen.findByText("OE-Gudang.xlsx siap direview.");
  fireEvent.click(
    within(toastOf("OE-Gudang.xlsx siap direview.")).getByRole("button", {
      name: "Tutup pemberitahuan",
    }),
  );
  act(() => offer.resolve(prepared("Penawaran", "Lampiran")));

  expect(await screen.findByText("Penawaran-Bahari.xlsx siap direview.")).toBeVisible();
  // The card still shows the OE that waits.
  flow.go(flow.card);
  expect(await screen.findByText("Siap direview")).toBeVisible();
});

it("keeps a failure in the notification when another reading is ready after it; Lihat opens the first", async () => {
  const flow = await setup();
  await readOEElsewhere(flow);
  const offer = readOffer(flow, "Penawaran-Bahari.xlsx");

  act(() =>
    flow.calls[0].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "OE-Gudang.xlsx: Berkas belum bisa dibaca.",
  );
  act(() => offer.resolve(prepared("Penawaran", "Lampiran")));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Penawaran-Bahari.xlsx siap direview. OE-Gudang.xlsx: Berkas belum bisa dibaca.",
  );
  // Lihat opens the first that ended: the OE's card, with Coba lagi.
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Lihat" }));
  await waitFor(() => expect(flow.page.path).toBe(flow.card));
  expect(screen.getByRole("button", { name: "Coba lagi" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

/** Whether closing or reloading the tab now asks first. */
function closingAsks() {
  const closing = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(closing);
  return closing.defaultPrevented;
}

it("asks before the tab closes while a file is read or waits to be used, not after", async () => {
  const flow = await setup();
  expect(closingAsks()).toBe(false);
  flow.choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  expect(closingAsks()).toBe(true);

  act(() => flow.calls[0].resolve(prepared("Lampiran", "RAB")));
  expect(await screen.findByText("Siap direview")).toBeVisible();
  expect(closingAsks()).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Lihat OE-Gudang.xlsx" }));
  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  fireEvent.click(within(choice).getByRole("button", { name: "Gunakan tabel Lampiran" }));
  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(closingAsks()).toBe(false);

  flow.go(flow.card);
  flow.choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() =>
    flow.calls[1].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")),
  );
  expect(await screen.findByText("Berkas belum bisa dibaca.", { selector: "p" })).toBeVisible();
  expect(closingAsks()).toBe(false);
});

it.each([
  ["10 MiB where the browser reads it", undefined, "Maks. 10 MiB."],
  ["50 MiB where the server reads it", 50 * 1024 * 1024, "Maks. 50 MiB."],
])("takes a Rincian Penawaran of up to %s; a Form A5 stays at 10 MiB", async (_, max, words) => {
  const flow = await setup();
  flow.commands.offerSpreadsheetMaxBytes = max;
  flow.go(`${flow.card}/vendor`);
  const hint = (slot: string) =>
    within(screen.getByRole("region", { name: slot })).getByText(/^Tarik berkas ke sini/);
  expect(hint("Form A5")).toHaveTextContent(
    "Tarik berkas ke sini atau pilih berkas. Maks. 10 MiB.",
  );
  expect(hint("Rincian Penawaran")).toHaveTextContent(
    `Tarik berkas ke sini atau pilih berkas. ${words}`,
  );
});

it("shows the steps of a Rincian Penawaran in its slot of the Vendor's documents", async () => {
  const flow = await setup();
  const { calls, go, publishOffer, procurement, page } = flow;
  go(`${flow.card}/vendor`);
  const pick = () =>
    fireEvent.change(screen.getByLabelText("Unggah Rincian Penawaran", { selector: "input" }), {
      target: { files: [new File(["penawaran"], "Penawaran-Bahari.xlsx")] },
    });
  const slot = () => screen.getByRole("region", { name: "Rincian Penawaran" });

  pick();
  expect(await within(slot()).findByText("Penawaran-Bahari.xlsx")).toBeVisible();
  act(() => calls[0].watch.onProgress!({ step: "OPEN", done: 0, parts: 1, seconds: 12 }));
  expect(steps()[1]).toBe("Membaca isi sheet: NOW");
  fireEvent.click(within(slot()).getByRole("button", { name: "Batal" }));
  expect(calls[0].watch.signal!.aborted).toBe(true);

  pick();
  await within(slot()).findByRole("list", { name: "Langkah membaca" });
  act(() => calls[1].resolve(prepared("Penawaran", "Lampiran")));
  expect(await within(slot()).findByText("Siap direview")).toBeVisible();
  fireEvent.click(within(slot()).getByRole("button", { name: "Lihat Penawaran-Bahari.xlsx" }));
  const choice = await screen.findByRole("dialog", { name: "Pilih tabel rincian" });
  fireEvent.click(within(choice).getByRole("button", { name: "Gunakan tabel Penawaran" }));

  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-10`);
  expect(publishOffer).toHaveBeenCalledWith(
    expect.objectContaining({ sheetId: "Penawaran", vendorId: "vendor-1" }),
  );
});

it("shows the steps of a new OE once while it replaces the current one, then on the card", async () => {
  await setup("proc-pipa-penyalur");
  fireEvent.click(screen.getByRole("button", { name: "Ganti OE" }));
  fireEvent.change(screen.getByLabelText("Pilih berkas OE terbaru", { selector: "input" }), {
    target: { files: [new File(["oe"], "OE-Baru.xlsx")] },
  });

  const dialog = await screen.findByRole("dialog", { name: /Ganti Owner Estimate/ });
  expect(await within(dialog).findByRole("list", { name: "Langkah membaca" })).toBeVisible();
  expect(screen.getAllByRole("list", { name: "Langkah membaca", hidden: true })).toHaveLength(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Tutup ganti OE" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByRole("list", { name: "Langkah membaca" })).toBeVisible();
  expect(screen.getByText("OE-Baru.xlsx")).toBeVisible();
});

it("tells that a file read again after a failure is ready, in place of the failure", async () => {
  const { calls, choose } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")));
  expect(await screen.findByText("OE-Gudang.xlsx: Berkas belum bisa dibaca.")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[1].resolve(prepared("RAB")));

  expect(await screen.findByText("OE-Gudang.xlsx siap direview.")).toBeVisible();
  expect(screen.queryByText("OE-Gudang.xlsx: Berkas belum bisa dibaca.")).not.toBeInTheDocument();
});

it("keeps each reading's failure on its own card, not in the Vendor's other slots", async () => {
  const flow = await setup();
  flow.choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() =>
    flow.calls[0].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")),
  );
  await screen.findByRole("button", { name: "Coba lagi" });

  flow.go(`${flow.card}/vendor`);
  const formA5 = await screen.findByRole("region", { name: "Form A5" });
  const offer = screen.getByRole("region", { name: "Rincian Penawaran" });
  expect(within(formA5).queryByRole("alert")).not.toBeInTheDocument();
  expect(within(offer).queryByRole("alert")).not.toBeInTheDocument();

  fireEvent.change(
    within(offer).getByLabelText("Unggah Rincian Penawaran", { selector: "input" }),
    {
      target: { files: [new File(["penawaran"], "Penawaran-Bahari.xlsx")] },
    },
  );
  await within(offer).findByRole("list", { name: "Langkah membaca" });
  act(() =>
    flow.calls[1].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")),
  );

  expect(await within(offer).findByRole("button", { name: "Coba lagi" })).toBeVisible();
  expect(within(formA5).queryByRole("alert")).not.toBeInTheDocument();
  expect(within(formA5).getByLabelText("Unggah Form A5", { selector: "input" })).toBeEnabled();
});

it("uploads nothing for a Lihat that an earlier load of the tab left in the history", async () => {
  const { calls, choose, publish, page, card } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("RAB")));
  await screen.findByText("Siap direview");

  // The first reading of the earlier load had the first id.
  act(() => void page.navigate(card, { state: { openReading: "reading-1" } }));

  await Promise.resolve();
  expect(publish).not.toHaveBeenCalled();
  expect(screen.getByText("Siap direview")).toBeVisible();
});

it("shows a failed reading of a new OE on the card when Ganti OE is closed", async () => {
  const { calls, prepare } = await setup("proc-pipa-penyalur");
  fireEvent.click(screen.getByRole("button", { name: "Ganti OE" }));
  fireEvent.change(screen.getByLabelText("Pilih berkas OE terbaru", { selector: "input" }), {
    target: { files: [new File(["oe"], "OE-Baru.xlsx")] },
  });
  const dialog = await screen.findByRole("dialog", { name: /Ganti Owner Estimate/ });
  await within(dialog).findByRole("list", { name: "Langkah membaca" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Tutup ganti OE" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  act(() => calls[0].reject(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca.")));

  expect(await screen.findByText("Berkas belum bisa dibaca.", { selector: "p" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  expect(await screen.findByRole("list", { name: "Langkah membaca" })).toBeVisible();
  expect(prepare).toHaveBeenCalledTimes(2);
});

it("asks a page with unsaved work before Lihat in the notification opens anything", async () => {
  const { calls, choose, publish, page, go, procurement } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  go("/belum-disimpan");
  act(() => calls[0].resolve(prepared("RAB")));
  await screen.findByText("OE-Gudang.xlsx siap direview.");
  const toast = toastOf("OE-Gudang.xlsx siap direview.");

  fireEvent.click(within(toast).getByRole("button", { name: "Lihat" }));
  const asked = await screen.findByRole("dialog", { name: "Perubahan belum disimpan" });

  expect(page.path).toBe("/belum-disimpan");
  expect(publish).not.toHaveBeenCalled();
  fireEvent.click(within(asked).getByRole("button", { name: "Tinggalkan" }));

  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-9`);
  expect(publish).toHaveBeenCalledTimes(1);
});

it("opens nothing when the Evaluator stays on the page with unsaved work", async () => {
  const { calls, choose, publish, page, go, card } = await setup();
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  go("/belum-disimpan");
  act(() => calls[0].resolve(prepared("RAB")));
  await screen.findByText("OE-Gudang.xlsx siap direview.");

  fireEvent.click(
    within(toastOf("OE-Gudang.xlsx siap direview.")).getByRole("button", { name: "Lihat" }),
  );
  const asked = await screen.findByRole("dialog", { name: "Perubahan belum disimpan" });
  fireEvent.click(within(asked).getByRole("button", { name: "Tetap di sini" }));

  expect(await screen.findByText("Halaman dengan perubahan")).toBeVisible();
  expect(page.path).toBe("/belum-disimpan");
  expect(publish).not.toHaveBeenCalled();

  // Going to the card later shows the file waiting there; it is not opened on its own.
  go(card);
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Perubahan belum disimpan" })).getByRole(
      "button",
      { name: "Tinggalkan" },
    ),
  );
  expect(await screen.findByRole("button", { name: "Lihat OE-Gudang.xlsx" })).toBeVisible();
  expect(page.path).toBe(card);
  expect(publish).not.toHaveBeenCalled();
});

/** Lihat's upload, held until the test lets it finish with `saved`. */
function heldUpload(spy: {
  mockImplementationOnce(answer: () => Promise<DocumentRecord>): unknown;
}) {
  let saved!: (document: DocumentRecord) => void;
  spy.mockImplementationOnce(() => new Promise<DocumentRecord>((resolve) => (saved = resolve)));
  return (document: DocumentRecord) => act(() => saved(document));
}

it("covers the OE card while Lihat opens the review", async () => {
  const { calls, choose, publish, procurement } = await setup();
  const save = heldUpload(publish);
  choose();
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("RAB")));
  fireEvent.click(await screen.findByRole("button", { name: "Lihat OE-Gudang.xlsx" }));

  expect(await screen.findByRole("status", { name: "Membuka OE-Gudang.xlsx" })).toHaveTextContent(
    "Membuka OE-Gudang.xlsx",
  );
  expect(screen.getByRole("button", { name: "Lihat OE-Gudang.xlsx" })).toBeDisabled();

  save({ id: "doc-9", procurementId: procurement.id } as DocumentRecord);
  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(screen.queryByRole("status", { name: /^Membuka/ })).not.toBeInTheDocument();
});

it("covers the Vendor's documents while Lihat opens the review; the dialog stays open", async () => {
  const flow = await setup();
  const { calls, publishOffer, go, page, procurement } = flow;
  const save = heldUpload(publishOffer);
  go(`${flow.card}/vendor`);
  fireEvent.change(screen.getByLabelText("Unggah Rincian Penawaran", { selector: "input" }), {
    target: { files: [new File(["penawaran"], "Penawaran-Bahari.xlsx")] },
  });
  await screen.findByRole("list", { name: "Langkah membaca" });
  act(() => calls[0].resolve(prepared("Penawaran")));
  fireEvent.click(await screen.findByRole("button", { name: "Lihat Penawaran-Bahari.xlsx" }));

  expect(
    await screen.findByRole("status", { name: "Membuka Penawaran-Bahari.xlsx" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tutup dokumen vendor" })).toBeDisabled();
  expect(screen.getByLabelText("Unggah Form A5", { selector: "input" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "Pilih Dokumen" })).toBeInTheDocument();

  save({ id: "doc-10", procurementId: procurement.id } as DocumentRecord);
  expect(await screen.findByText("Halaman review")).toBeVisible();
  expect(page.path).toBe(`/pengadaan/${procurement.id}/review/doc-10`);
});
