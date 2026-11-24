import { useMemo, useState } from "react";
import { referencePrice } from "../domain/estimate-aid";
import type { HistoricalItem } from "../domain/models";
import { useHistoricalPricesCommands, useHistoricalPricesData } from "./binding";

export interface CalculatorReference {
  item: HistoricalItem;
  /** Material plus Jasa per unit. */
  total: string;
  /** The original file, when it can be opened. */
  source?: { name: string; path: string };
}

const QUANTITY = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

export function useCalculator() {
  const commands = useHistoricalPricesCommands();
  const state = useHistoricalPricesData();
  // The Kalkulator opens on the latest result, so it is not lost by leaving the page.
  const latest = state.estimates[0];
  const [description, setDescriptionValue] = useState(latest?.description ?? "");
  const [unit, setUnitValue] = useState(latest?.unit ?? "");
  const [quantity, setQuantityValue] = useState(latest?.quantity ?? "");
  const [quantityError, setQuantityError] = useState("");
  const [estimateId, setEstimateId] = useState(latest?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [noMatch, setNoMatch] = useState(false);
  const [error, setError] = useState("");
  const units = useMemo(
    () =>
      [...new Set(state.historicalItems.map((item) => item.unit))].sort((a, b) =>
        a.localeCompare(b, "id-ID"),
      ),
    [state.historicalItems],
  );
  const estimate = noMatch ? undefined : state.estimates.find((e) => e.id === estimateId);
  const references = useMemo<CalculatorReference[]>(() => {
    if (!estimate) return [];
    const sources = new Map(commands.availableSources().map((source) => [source.id, source]));
    const documents = new Map(state.documents.map((document) => [document.id, document]));
    return estimate.referenceIds.flatMap((id) => {
      const item = state.historicalItems.find((reference) => reference.id === id);
      if (!item) return [];
      const file = sources.get(documents.get(item.documentId)?.sourceId ?? "");
      return [
        {
          item,
          total: referencePrice(item),
          ...(file ? { source: { name: item.documentName, path: file.path } } : {}),
        },
      ];
    });
  }, [commands, estimate, state.documents, state.historicalItems]);
  const edited = <T>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setError("");
      setNoMatch(false);
    };
  };
  const setQuantity = edited((value: string) => {
    setQuantityError("");
    setQuantityValue(value);
  });
  const calculate = async () => {
    if (!QUANTITY.test(quantity.trim())) {
      setQuantityError("Isi dengan angka, misalnya 10 atau 2.5");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await commands.estimate({
        description: description.trim(),
        unit,
        quantity: quantity.trim(),
      });
      setEstimateId(result.id);
      setNoMatch(false);
    } catch (e) {
      if ((e as { code?: unknown }).code === "INSUFFICIENT_DATA") setNoMatch(true);
      else
        setError(e instanceof Error ? e.message : "Estimasi belum berhasil. Silakan coba kembali.");
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setDescriptionValue("");
    setUnitValue("");
    setQuantityValue("");
    setQuantityError("");
    setEstimateId("");
    setNoMatch(false);
    setError("");
  };
  return {
    description,
    setDescription: edited(setDescriptionValue),
    unit,
    setUnit: edited(setUnitValue),
    units,
    quantity,
    setQuantity,
    quantityError,
    canCalculate: !busy && !!description.trim() && !!unit && !!quantity.trim(),
    busy,
    calculate,
    reset,
    estimate,
    references,
    noMatch,
    error,
  };
}

export type CalculatorModel = ReturnType<typeof useCalculator>;
