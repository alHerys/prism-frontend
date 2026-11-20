import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../testing/application";
import { ApplicationProviders } from "../../app/providers/ApplicationProviders";
import HistoryPage from "./HistoryPage";
import { countBy, lastDays } from "./history-statistics";

afterEach(cleanup);

function renderPage() {
  const application = createApplication(createLocalRuntime(true, true));
  render(
    <ApplicationProviders application={application}>
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    </ApplicationProviders>,
  );
}

const figure = (label: string) =>
  within(screen.getByRole("region", { name: "Ringkasan riwayat" }))
    .getByText(label, { selector: "span" })
    .parentElement!.querySelector("strong")!.textContent;
const rows = () => within(screen.getByRole("table", { name: "Aktivitas" })).getAllByRole("row");
const count = () => Number.parseInt(screen.getByText(/^\d+ aktivitas$/).textContent!, 10);

describe("Riwayat & Statistik", () => {
  it("shows figures, charts and the activity table on one page without tabs", () => {
    renderPage();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    for (const label of [
      "Aktivitas",
      "Hari aktif",
      "Pengadaan terkait",
      "Hasil Evaluasi",
      "Dokumen diproses",
      "Dokumen Draft",
    ])
      expect(figure(label)).toMatch(/^\d+$/);
    for (const heading of ["Aktivitas per hari", "Per jenis", "Per modul"])
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(
      within(screen.getByRole("table", { name: "Aktivitas" }))
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Waktu", "Aktivitas", "Oleh", "Jenis", "Pengadaan", "Modul"]);
    expect(Number(figure("Aktivitas"))).toBe(count());
    expect(rows()).toHaveLength(11);
    expect(
      new Set(
        rows()
          .slice(1)
          .map((row) => within(row).getAllByRole("cell")[2].textContent),
      ),
    ).toEqual(new Set(["Dewi Anggraini", "Bayu Pratama", "Sari Kusuma"]));
    expect(screen.getByRole("textbox", { name: "Cari aktivitas" })).toHaveAttribute(
      "data-workspace-search",
    );
    expect(screen.queryByRole("button", { name: /Ekspor Excel/ })).not.toBeInTheDocument();
  });

  it("filters the table from a chart part and clears it from the chip", async () => {
    renderPage();
    const all = count();
    const bars = screen.getByRole("list", { name: "Aktivitas per jenis" });
    const evaluated = within(bars).getByRole("button", { name: /^Evaluasi selesai/ });
    const expected = Number(evaluated.textContent!.match(/\d+$/)![0]);
    await userEvent.click(evaluated);
    expect(evaluated).toHaveAttribute("aria-pressed", "true");
    expect(count()).toBe(expected);
    expect(
      rows()
        .slice(1)
        .every((row) => row.textContent!.includes("Evaluasi selesai")),
    ).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Hapus filter Evaluasi selesai" }));
    expect(count()).toBe(all);
    expect(screen.queryByRole("button", { name: "Hapus semua" })).not.toBeInTheDocument();
  });

  it("keeps the module legend, the module select and the day columns in step", async () => {
    renderPage();
    const legend = screen.getByRole("list", { name: "Aktivitas per modul" });
    const hea = within(legend).getByRole("button", { name: /^HEA/ });
    await userEvent.click(hea);
    expect(screen.getByRole("combobox", { name: "Modul" })).toHaveValue("HEA");
    expect(
      rows()
        .slice(1)
        .every((row) => row.lastElementChild!.textContent === "HEA"),
    ).toBe(true);
    expect(within(legend).getByRole("button", { name: /^Harga Timpang/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    const day = screen.getAllByRole("button", { name: /: \d+ aktivitas$/ }).at(-1)!;
    day.focus();
    await userEvent.keyboard("{Enter}");
    expect(day).toHaveAttribute("aria-pressed", "true");
    const start = screen.getByLabelText("Dari tanggal");
    expect(start).not.toHaveValue("");
    expect(screen.getByLabelText("Sampai tanggal")).toHaveValue((start as HTMLInputElement).value);

    await userEvent.click(screen.getByRole("button", { name: "Hapus semua" }));
    expect(screen.getByRole("combobox", { name: "Modul" })).toHaveValue("");
    expect(start).toHaveValue("");
  });

  it("searches activities and pages through them", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /Selanjutnya/ }));
    expect(screen.getByLabelText("Halaman 2 dari 3")).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Cari aktivitas" }),
      "Estimasi Pengecatan",
    );
    expect(count()).toBe(1);
    expect(figure("Aktivitas")).toBe("1");
    expect(screen.queryByRole("button", { name: /Selanjutnya/ })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: "Cari aktivitas" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Cari aktivitas" }), "tidak ada");
    expect(screen.getByRole("heading", { name: "Tidak ada aktivitas" })).toBeInTheDocument();
  });
});

describe("history statistics", () => {
  it("counts the last days ending on the given day, quiet days as zero", () => {
    const days = lastDays(
      [
        "2026-11-16T03:00:00Z",
        "2026-11-16T05:00:00Z",
        "2026-11-14T03:00:00Z",
        "2026-10-01T03:00:00Z",
      ],
      "2026-11-16",
      3,
    );
    expect(days).toEqual([
      { day: "2026-11-14", count: 1 },
      { day: "2026-11-15", count: 0 },
      { day: "2026-11-16", count: 2 },
    ]);
    expect(lastDays([], "2026-11-16")).toHaveLength(14);
  });

  it("orders counts from most to least frequent", () => {
    expect(countBy(["a", "b", "b", "c", "b", "c"], (value) => value)).toEqual([
      ["b", 3],
      ["c", 2],
      ["a", 1],
    ]);
  });
});
