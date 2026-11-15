import { ResultPanel } from "../../evaluations/presentation/ResultPanel";
import { createTestSession } from "../../../infrastructure/local/testing/test-session";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";

import { ToastProvider } from "../../../shared/ui/toast-provider";

import { HEAPanel } from "../../hea/presentation/HEAPanel";
import { ProcurementTable } from "./ProcurementTable";
afterEach(cleanup);
describe("Preferensi evaluasi", () => {
  it("evaluates all current confirmed A5 files without a selection panel", async () => {
    const runtime = createLocalRuntime(true, true);
    const application = createApplication(runtime);
    const before = runtime.documents.queries.getSnapshot();
    const procurement = before.procurements.find((p) => p.id === "proc-genset")!;
    const a5 = before.documents.filter(
      (d) => d.procurementId === procurement.id && d.kind === "FORM_A5",
    );
    await runtime.documents.gateway.removeVendorDocument(procurement.id, a5[1].id, a5[1].revision);
    await runtime.documents.gateway.uploadDocument({
      procurementId: procurement.id,
      vendorId: a5[0].vendorId,
      kind: "FORM_A5",
      sourceId: a5[0].sourceId,
      name: "Unconfirmed.pdf",
    });
    const evaluate = vi.spyOn(application.hea.commands, "evaluateWithPreferences");
    render(
      <MemoryRouter>
        <ApplicationProviders application={application}>
          <ToastProvider>
            <HEAPanel procurement={procurement} ResultView={ResultPanel} />
          </ToastProvider>
        </ApplicationProviders>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Progres evaluasi" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    });
    expect(evaluate).toHaveBeenCalledWith(
      expect.objectContaining({ procurementId: procurement.id, documentIds: [a5[0].id] }),
    );
    const snapshot = await evaluate.mock.results[0].value;
    expect(snapshot.inputs).toMatchObject({
      documents: [expect.objectContaining({ id: a5[0].id })],
    });
  });
  it("requires both percentage fields and keeps edits unsaved until evaluation", async () => {
    const runtime = createLocalRuntime(true, true);
    const service = createTestSession(true, true, runtime);
    const procurement = () =>
      service.getState().procurements.find((p) => p.id === "proc-pipa-penyalur")!;
    const initial = procurement();
    await act(async () => {
      await service.setPreferences(
        initial.id,
        { preferensi_barang: "0.15", preferensi_jasa: "0.075" },
        initial.preferenceRevision,
      );
    });
    render(
      <MemoryRouter>
        <ApplicationProviders application={createApplication(runtime)}>
          <ToastProvider>
            <HEAPanel procurement={procurement()} ResultView={ResultPanel} />
          </ToastProvider>
        </ApplicationProviders>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Konfirmasi preferensi" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Preferensi barang (%)"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Preferensi barang (%)"), { target: { value: "20" } });
    expect(screen.getByRole("button", { name: "Simpan" })).toBeEnabled();
    expect(procurement().preferences?.preferensi_barang).toBe("0.15");
  });
  it("shows only a short message while no Form A5 can be counted", () => {
    const runtime = createLocalRuntime(true, true);
    const application = createApplication(runtime);
    const procurement = runtime.documents.queries
      .getSnapshot()
      .procurements.find((p) => p.id === "proc-dermaga")!;
    render(
      <MemoryRouter>
        <ApplicationProviders application={application}>
          <ToastProvider>
            <HEAPanel procurement={procurement} ResultView={ResultPanel} />
          </ToastProvider>
        </ApplicationProviders>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Buka Form A5 berikut/)).toHaveTextContent(
      "Form-A5-Karang-Bahari-Wiratama.pdf",
    );
    expect(screen.queryByLabelText("Preferensi barang (%)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simpan" })).not.toBeInTheDocument();
  });
});

describe("Pencarian pengadaan", () => {
  it("menemukan pengadaan melalui vendor dan dokumen tanpa menampilkan pengadaan lain", () => {
    const runtime = createLocalRuntime(true, true);
    const service = createTestSession(true, true, runtime);
    const state = service.getState();
    const genset = state.procurements.find((p) => p.id === "proc-genset")!;
    const pipeline = state.procurements.find((p) => p.id === "proc-pipa-penyalur")!;
    const vendor = state.vendors.find((v) => v.procurementId === genset.id)!;
    const document = state.documents.find((d) => d.procurementId === genset.id)!;
    render(
      <MemoryRouter>
        <ApplicationProviders application={createApplication(runtime)}>
          <ProcurementTable items={state.procurements} />
        </ApplicationProviders>
      </MemoryRouter>,
    );
    const search = screen.getByRole("textbox", { name: "Cari pengadaan" });
    for (const query of [vendor.name, document.name]) {
      fireEvent.change(search, { target: { value: query } });
      expect(screen.getByRole("link", { name: genset.name })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: pipeline.name })).not.toBeInTheDocument();
    }
    fireEvent.change(search, { target: { value: "tidak-ada-hasil" } });
    expect(screen.getByText("Pengadaan tidak ditemukan")).toBeInTheDocument();
  });
});
