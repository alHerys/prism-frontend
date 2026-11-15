import { it, expect, vi, afterEach } from "vitest";
import { createA5Intelligence, readCandidate } from "./a5-intelligence";
const field = (value: string | null) => ({ value, quote: value, page: 1 });
const payload = () => ({
  sha256: "a".repeat(64),
  candidate: {
    vendor_name: "PT A",
    vendor_quote: "PT A",
    hpb: field("1000"),
    hpj: field("300"),
    knb: field("25"),
    tkdn_barang: field("0.4"),
    tkdn_jasa: field(null),
  },
  warnings: ["Lengkapi TKDN jasa"],
});
const file = { name: "Form A5.pdf", size: 5, arrayBuffer: async () => new ArrayBuffer(5) };
const amount = (value: string, page: number | null = 2) => ({
  value,
  quote: page ? `Rp ${value}` : null,
  page,
});
// Invented figures, shaped like the printed Komponen Biaya table.
const table = () => ({
  goods: [
    { name: "Material uji", domestic: amount("400"), foreign: amount("300"), total: amount("700") },
    {
      name: "Peralatan uji",
      domestic: amount("100"),
      foreign: amount("200"),
      total: amount("300"),
    },
  ],
  services: [
    {
      name: "Manajemen uji",
      domestic: amount("250"),
      foreign: amount("50", null),
      total: amount("300"),
    },
  ],
  printed: {
    goods: { domestic: amount("500"), foreign: amount("500"), total: amount("1000") },
    services: { domestic: amount("250"), foreign: amount("50"), total: amount("300") },
    combined: { domestic: amount("750"), foreign: amount("550"), total: amount("1300") },
    offer_total: amount("1325", 3),
  },
});
const withTable = (komponen_biaya: unknown) => ({
  ...payload(),
  candidate: { ...payload().candidate, komponen_biaya },
});
afterEach(() => vi.useRealTimers());
it("reads the Komponen Biaya table with the quote and page of every figure", async () => {
  const request = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(withTable(table())), { status: 200 }),
  );
  const result = await createA5Intelligence("/api", request).extract(file, "id");
  expect(result.values.komponen_biaya).toEqual({
    goods: [
      { name: "Material uji", domestic: "400", foreign: "300", total: "700" },
      { name: "Peralatan uji", domestic: "100", foreign: "200", total: "300" },
    ],
    services: [{ name: "Manajemen uji", domestic: "250", foreign: "50", total: "300" }],
    printed: {
      goods: { domestic: "500", foreign: "500", total: "1000" },
      services: { domestic: "250", foreign: "50", total: "300" },
      combined: { domestic: "750", foreign: "550", total: "1300" },
      offerTotal: "1325",
    },
  });
  expect(result.values.hpb).toBe("1000");
  expect(result.warnings).toEqual(["Lengkapi TKDN jasa"]);
  const source = (field: string) => result.sources.find((s) => s.field === field);
  expect(source("komponen_biaya.goods.1.foreign")).toEqual({
    field: "komponen_biaya.goods.1.foreign",
    location: "Halaman 2",
    quote: "Rp 200",
  });
  expect(source("komponen_biaya.services.0.foreign")).toEqual({
    field: "komponen_biaya.services.0.foreign",
    location: "Lokasi perlu diperiksa",
    quote: "",
  });
  expect(source("komponen_biaya.printed.offerTotal")?.location).toBe("Halaman 3");
  expect(result.sources.filter((s) => s.field.startsWith("komponen_biaya."))).toHaveLength(19);
});
it.each([
  ["absent", payload()],
  ["null", withTable(null)],
])("keeps the five figures alone when the table is %s", (_, response) => {
  const result = readCandidate(response);
  expect(result.values).toEqual({
    hpb: "1000",
    hpj: "300",
    knb: "25",
    tkdn_barang: "0.4",
    tkdn_jasa: "",
  });
  expect(result.warnings).toEqual(["Lengkapi TKDN jasa"]);
  expect(result.sources.map((s) => s.field)).toEqual([
    "hpb",
    "hpj",
    "knb",
    "tkdn_barang",
    "tkdn_jasa",
    "vendor_name",
  ]);
});
it("ignores fields the contract does not name and keeps names as printed", () => {
  const result = readCandidate(
    withTable({
      ...table(),
      goods: [{ ...table().goods[0], name: "Material\nuji", tkdn: amount("57") }],
      services: [],
    }),
  );
  expect(result.values.komponen_biaya?.goods).toEqual([
    { name: "Material\nuji", domestic: "400", foreign: "300", total: "700" },
  ]);
  expect(result.values.komponen_biaya?.services).toEqual([]);
  expect(result.sources.some((s) => s.field === "komponen_biaya.goods.0.tkdn")).toBe(false);
  expect(result.warnings).toEqual(["Lengkapi TKDN jasa"]);
});
const line = (change: object) => ({ ...table().goods[0], ...change });
it.each([
  ["not an object", "tabel"],
  ["lines that are not a list", { ...table(), goods: line({}) }],
  ["no lines at all", { ...table(), goods: [], services: [] }],
  ["a line without a name", { ...table(), goods: [line({ name: " " })] }],
  ["a control character in a name", { ...table(), goods: [line({ name: "Material\u0001" })] }],
  ["a name that is not text", { ...table(), goods: [line({ name: 7 })] }],
  ["an overlong name", { ...table(), goods: [line({ name: "a".repeat(201) })] }],
  ["a formatted figure", { ...table(), goods: [line({ domestic: amount("1.000.000") })] }],
  ["a figure without a value", { ...table(), goods: [line({ total: amount("", 2) })] }],
  ["a null value", { ...table(), goods: [line({ foreign: { ...amount("1"), value: null } })] }],
  ["a page out of range", { ...table(), goods: [line({ domestic: amount("400", 0) })] }],
  ["a missing printed total", { ...table(), printed: { ...table().printed, offer_total: null } }],
  ["no printed totals", { goods: table().goods, services: table().services }],
])("drops a table with %s, warns, and keeps the five figures", (_, komponen_biaya) => {
  const result = readCandidate(withTable(komponen_biaya));
  expect(result.values).toEqual({
    hpb: "1000",
    hpj: "300",
    knb: "25",
    tkdn_barang: "0.4",
    tkdn_jasa: "",
  });
  expect(result.warnings).toEqual([
    "Lengkapi TKDN jasa",
    "Tabel Komponen Biaya belum dapat dibaca; periksa Form A5.",
  ]);
  expect(result.sources.some((s) => s.field.startsWith("komponen_biaya"))).toBe(false);
});
it("sends raw bytes to the configured backend without provider secrets and preserves missing fields", async () => {
  const request = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(payload()), { status: 200 }),
  );
  const result = await createA5Intelligence("/api/", request).extract(file, "id");
  expect(request.mock.calls[0][0]).toBe("/api/form-a5/extractions");
  expect(request.mock.calls[0][1]?.headers).toEqual({
    "Content-Type": "application/pdf",
    "X-Document-Filename": "Form%20A5.pdf",
  });
  expect(result.values.tkdn_jasa).toBe("");
  expect(result.sources.find((s) => s.field === "vendor_name")?.quote).toBe("PT A");
});
it("rejects malformed identities, decimals, page locations and missing contract fields", () => {
  expect(() => readCandidate({ ...payload(), sha256: "bad" })).toThrow();
  expect(() =>
    readCandidate({ ...payload(), candidate: { ...payload().candidate, hpb: field("NaN") } }),
  ).toThrow();
  expect(() =>
    readCandidate({
      ...payload(),
      candidate: { ...payload().candidate, tkdn_barang: field("40") },
    }),
  ).toThrow();
  expect(() =>
    readCandidate({ ...payload(), candidate: { ...payload().candidate, vendor_name: 123 } }),
  ).toThrow();
});
it("maps provider configuration errors and never fabricates a successful result", async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ error: { code: "PROVIDER_NOT_CONFIGURED" } }), { status: 503 }),
  );
  await expect(createA5Intelligence("/api", request).extract(file, "id")).rejects.toThrow(
    "belum dikonfigurasi",
  );
});
it("times out and cancels requests through the infrastructure adapter", async () => {
  vi.useFakeTimers();
  const request = vi.fn<typeof fetch>(
    (_, init) =>
      new Promise((_, reject) =>
        init!.signal!.addEventListener("abort", () => reject(new Error("Aborted"))),
      ),
  );
  const adapter = createA5Intelligence("/api", request);
  const timeout = expect(adapter.extract(file, "timeout")).rejects.toThrow("batas waktu");
  await vi.advanceTimersByTimeAsync(60000);
  await timeout;
  const cancelled = expect(adapter.extract(file, "cancel")).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(0);
  adapter.cancel("cancel");
  await cancelled;
});
