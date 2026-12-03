import { expect, it } from "vitest";
import { readingSteps, timeLeft } from "./progress";
import type { ReadingProgress } from "../../application/spreadsheet-ports";

const news = (step: ReadingProgress["step"], done = 0, parts = 1, seconds = 20) => ({
  step,
  done,
  parts,
  seconds,
});

/** Each step as `label: state`, in order. */
const shown = (progress: ReadingProgress | undefined) =>
  readingSteps(progress).map(({ label, state }) => `${label}: ${state}`);

it("shows the file received as the step under way before the reader's first news", () => {
  expect(shown(undefined)).toEqual([
    "Berkas diterima: NOW",
    "Membaca isi sheet: TODO",
    "Mengenali susunan tabel: TODO",
    "Memeriksa hitungan: TODO",
  ]);
});

it("moves the step under way with the reader's news", () => {
  expect(shown(news("OPEN"))).toEqual([
    "Berkas diterima: DONE",
    "Membaca isi sheet: NOW",
    "Mengenali susunan tabel: TODO",
    "Memeriksa hitungan: TODO",
  ]);
  expect(shown(news("READ", 1, 1))).toEqual([
    "Berkas diterima: DONE",
    "Membaca isi sheet: DONE",
    "Mengenali susunan tabel: NOW",
    "Memeriksa hitungan: TODO",
  ]);
  expect(shown(news("CHECK", 3, 3))).toEqual([
    "Berkas diterima: DONE",
    "Membaca isi sheet: DONE",
    "Mengenali susunan tabel: DONE",
    "Memeriksa hitungan: NOW",
  ]);
});

it("counts the parts of a reading in more than one part while they are read", () => {
  expect(shown(news("READ", 2, 3))[2]).toBe("Mengenali susunan tabel (bagian 2 dari 3): NOW");
  expect(shown(news("CHECK", 3, 3))[2]).toBe("Mengenali susunan tabel: DONE");
});

it("finishes every step at once when a kept answer is used", () => {
  expect(shown(news("STORED", 0, 0, 0))).toEqual([
    "Berkas diterima: DONE",
    "Membaca isi sheet: DONE",
    "Mengenali susunan tabel: DONE",
    "Memeriksa hitungan: DONE",
  ]);
});

it("counts the time left down from the estimate, never to zero or below", () => {
  expect(timeLeft(undefined, 0)).toBeUndefined();
  expect(timeLeft(news("STORED", 0, 0, 0), 0)).toBeUndefined();
  expect(timeLeft(news("OPEN", 0, 1, 41), 0)).toBe("sekitar 41 detik lagi");
  expect(timeLeft(news("OPEN", 0, 1, 41), 10.5)).toBe("sekitar 31 detik lagi");
  expect(timeLeft(news("OPEN", 0, 1, 41), 40.2)).toBe("sebentar lagi");
  expect(timeLeft(news("OPEN", 0, 1, 41), 90)).toBe("sebentar lagi");
  expect(timeLeft(news("OPEN", 0, 4, 200), 20)).toBe("sekitar 3 menit lagi");
});
