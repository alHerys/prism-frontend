// @vitest-environment node
import { expect, it } from "vitest";
import { createLocalRuntime } from "../runtime";

it("notes a Berita Acara and an Excel report apart in Riwayat Aktivitas", async () => {
  const runtime = createLocalRuntime(true, true);
  const data = () => runtime.evaluations.queries.getSnapshot();
  const result = data().snapshots.find((s) => s.module === "HEA")!;
  await runtime.evaluations.gateway.recordExport(result.id, "BERITA_ACARA");
  await runtime.evaluations.gateway.recordExport(result.id);
  const exported = data().events.filter((e) => e.type === "EXPORTED" && e.snapshotId === result.id);
  expect(exported.map((e) => [e.module, e.summary])).toEqual(
    expect.arrayContaining([
      ["HEA", "Berita Acara dibuat"],
      ["HEA", "Laporan Excel dibuat"],
    ]),
  );
  expect(exported).toHaveLength(2);
});
