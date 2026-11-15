import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { useProcurementData } from "./binding";
import { ProcurementTable } from "./ProcurementTable";

function LiveTable() {
  const state = useProcurementData();
  return <ProcurementTable items={state.procurements} />;
}

function renderTable() {
  const application = createApplication(createLocalRuntime(true, true));
  render(
    <MemoryRouter>
      <ApplicationProviders application={application}>
        <LiveTable />
      </ApplicationProviders>
    </MemoryRouter>,
  );
  return application;
}

function names() {
  return within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("link")[0].textContent);
}

const tank = "Pengecatan Tangki Penyimpanan";
const storage = "Pemeliharaan Tangki Timbun";
const genset = "Pengadaan dan Pemasangan Genset";
const fire = "Perbaikan Sistem Proteksi Kebakaran";
const pipeline = "Penggantian Pipa Penyalur BBM Terminal";
const jetty = "Perbaikan Dermaga dan Pengecatan";
const prepared = [tank, storage, genset, fire, pipeline, jetty];

function preparedNames() {
  return names().filter((name) => prepared.includes(name!));
}

afterEach(cleanup);

describe("Kontrol tabel pengadaan", () => {
  it("mengurutkan setiap kolom bisnis dan hanya menunjukkan arah pada kolom aktif", async () => {
    const user = userEvent.setup();
    const application = renderTable();
    await act(() => application.procurement.commands.addVendor("proc-dermaga", "Vendor tambahan"));
    expect(preparedNames()).toEqual([storage, genset, tank, pipeline, jetty, fire]);
    expect(screen.getByRole("columnheader", { name: "Pengadaan" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    // Equal vendor counts keep the name order.
    await user.click(screen.getByRole("button", { name: "Vendor" }));
    expect(preparedNames()).toEqual([tank, genset, storage, jetty, pipeline, fire]);
    await user.click(screen.getByRole("button", { name: "Vendor" }));
    expect(preparedNames()).toEqual([fire, pipeline, storage, jetty, genset, tank]);
    expect(screen.getByRole("columnheader", { name: "Vendor" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    expect(screen.queryByRole("columnheader", { name: "Dokumen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Kesiapan" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pengadaan" }));
    await user.click(screen.getByRole("button", { name: "Pengadaan" }));
    expect(preparedNames()).toEqual([fire, jetty, pipeline, tank, genset, storage]);
    const header = within(screen.getByRole("table")).getAllByRole("row")[0];
    expect(header.querySelectorAll(".table-sort svg")).toHaveLength(1);
    expect(header.querySelectorAll("[aria-sort]")).toHaveLength(1);
  });

  it("menerapkan pilihan menu pada data dan mempertahankan pencarian setelah Escape", async () => {
    const user = userEvent.setup();
    renderTable();
    const trigger = screen.getByRole("button", { name: "Urutkan pengadaan" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const menu = screen.getByRole("dialog", { name: "Urutkan pengadaan" });
    expect(within(menu).getByRole("button", { name: "Tutup urutan pengadaan" })).toHaveFocus();
    await user.tab();
    expect(within(menu).getByRole("radio", { name: "Nama pengadaan" })).toHaveFocus();
    await user.click(within(menu).getByRole("radio", { name: "Jumlah vendor" }));
    await user.click(within(menu).getByRole("radio", { name: "Menurun" }));
    expect(preparedNames()).toEqual([fire, pipeline, storage, genset, jetty, tank]);
    expect(within(menu).queryByRole("radio", { name: "Perlu ditinjau" })).toBeNull();
    expect(within(menu).queryByRole("radio", { name: "Terkonfirmasi" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    const search = screen.getByRole("textbox", { name: "Cari pengadaan" });
    await user.type(search, "Arus");
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Tutup urutan pengadaan" }));
    expect(trigger).toHaveFocus();
    expect(search).toHaveValue("Arus");
    expect(names()).toEqual([pipeline, genset]);
    expect(
      screen.queryByRole("combobox", { name: "Filter kesiapan pengadaan" }),
    ).not.toBeInTheDocument();
  });

  it("mempertahankan paging dan data baru serta kembali ke halaman awal saat sort berubah", async () => {
    const user = userEvent.setup();
    const application = renderTable();
    for (let index = 0; index < 8; index++) {
      await act(() =>
        application.procurement.commands.createProcurement({
          name: `Pengadaan tambahan ${index}`,
          number: `TABLE-${index}`,
          functionName: "Maintenance",
        }),
      );
    }
    expect(screen.queryByText(/^Menampilkan/)).not.toBeInTheDocument();
    const total = application.procurement.queries.getSnapshot().procurements.length;
    expect(names()).toHaveLength(10);
    await user.click(screen.getByRole("button", { name: "Selanjutnya" }));
    expect(screen.getByLabelText("Halaman 2 dari 2")).toBeInTheDocument();
    expect(names()).toHaveLength(total - 10);
    await user.click(screen.getByRole("button", { name: "Vendor" }));
    expect(screen.getByLabelText("Halaman 1 dari 2")).toBeInTheDocument();
    await user.type(
      screen.getByRole("textbox", { name: "Cari pengadaan" }),
      "Pengadaan tambahan 7",
    );
    expect(names()).toEqual(["Pengadaan tambahan 7"]);
    expect(screen.getByRole("button", { name: "Selanjutnya" })).toBeDisabled();
    expect(
      screen.getByRole("combobox", { name: "Jumlah pengadaan per halaman" }),
    ).toBeInTheDocument();
  });
});
