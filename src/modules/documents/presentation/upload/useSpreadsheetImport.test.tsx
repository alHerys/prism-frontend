import { act, cleanup, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../../../../shared/ui/toast-provider";
import { DomainError } from "../../../../shared/kernel/validation";
import { SPREADSHEET_NOT_READ } from "../../application/spreadsheet-ports";
import type { PreparedSpreadsheet } from "../../application/spreadsheet-ports";
import type { DocumentRecord } from "../../domain/models";
import { useSpreadsheetImport } from "./useSpreadsheetImport";

afterEach(cleanup);

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <ToastProvider>{children}</ToastProvider>
  </MemoryRouter>
);
const prepared = {
  id: "oe-source-1",
  name: "OE.xlsx",
  sheets: [{ id: "RAB", name: "RAB", rows: 3, table: {} }],
} as unknown as PreparedSpreadsheet;

function importing(prepare: (file: File) => Promise<PreparedSpreadsheet>) {
  const publish = vi.fn(async () => ({ id: "doc-1", procurementId: "proc-1" }) as DocumentRecord);
  const hook = renderHook(
    () =>
      useSpreadsheetImport({
        slot: { kind: "OE", procurementId: "proc-1" },
        prepare,
        publish,
        release: () => undefined,
        successMessage: "Tabel OE selesai dibaca.",
      }),
    { wrapper },
  );
  return { hook, publish };
}

it("reads the same file again on Coba lagi after a reading that failed", async () => {
  const prepare = vi
    .fn<(file: File) => Promise<PreparedSpreadsheet>>()
    .mockRejectedValueOnce(new DomainError(SPREADSHEET_NOT_READ, "Berkas belum bisa dibaca."))
    .mockResolvedValueOnce(prepared);
  const { hook, publish } = importing(prepare);
  const file = new File(["x"], "OE.xlsx");

  await act(() => hook.result.current.upload(file));
  expect(hook.result.current.failure).toBe("Berkas belum bisa dibaca.");
  expect(hook.result.current.retry).toBeDefined();

  await act(async () => hook.result.current.retry!());
  await vi.waitFor(() => expect(publish).toHaveBeenCalledWith("oe-source-1", "RAB"));
  expect(prepare).toHaveBeenNthCalledWith(2, file, expect.any(Function));
  expect(hook.result.current.failure).toBe("");
  expect(hook.result.current.retry).toBeUndefined();
});

it("offers no Coba lagi when the file itself is refused", async () => {
  const { hook } = importing(async () => {
    throw new DomainError("UNSUPPORTED_DOCUMENT", "Pilih XLSX OE dengan ukuran maksimal 10 MiB.");
  });

  await act(() => hook.result.current.upload(new File(["x"], "OE.pdf")));

  expect(hook.result.current.failure).toBe("Pilih XLSX OE dengan ukuran maksimal 10 MiB.");
  expect(hook.result.current.retry).toBeUndefined();
});
