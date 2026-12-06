import { useMemo, useState } from "react";
import type { HistoricalItem } from "../domain/models";
import { useHistoricalPricesCommands, useHistoricalPricesData } from "./binding";

export interface CalculatorReference {
  item: HistoricalItem;
  /** The original file, when it can be opened. */
  source?: { name: string; path: string };
  /** An Acuan Mirip the price uses. */
  similar?: boolean;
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
  /** The result shown before "Pakai acuan mirip", to go back to when the words change. */
  const [beforeSimilarId, setBeforeSimilarId] = useState("");
  const [busy, setBusy] = useState(false);
  const [noMatch, setNoMatch] = useState(false);
  const [similarItems, setSimilarItems] = useState<HistoricalItem[]>([]);
  const [similarUnavailable, setSimilarUnavailable] = useState(false);
  const [error, setError] = useState("");
  const units = state.units;
  const estimate = noMatch ? undefined : state.estimates.find((e) => e.id === estimateId);
  const withSource = useMemo(() => {
    const sources = new Map(commands.availableSources().map((source) => [source.id, source]));
    const documents = new Map(state.documents.map((document) => [document.id, document]));
    return (item: HistoricalItem, similar = false): CalculatorReference => {
      const file = sources.get(documents.get(item.documentId)?.sourceId ?? "");
      return {
        item,
        ...(file ? { source: { name: item.documentName, path: file.path } } : {}),
        ...(similar ? { similar } : {}),
      };
    };
  }, [commands, state.documents]);
  const references = useMemo<CalculatorReference[]>(() => {
    if (!estimate) return [];
    const similar = new Set(estimate.similarIds);
    return estimate.referenceIds.flatMap((id) => {
      const item = state.historicalItems.find((reference) => reference.id === id);
      return item ? [withSource(item, similar.has(id))] : [];
    });
  }, [estimate, state.historicalItems, withSource]);
  const similarCandidates = useMemo(
    () => similarItems.map((item) => withSource(item)),
    [similarItems, withSource],
  );
  const forgetSimilar = () => {
    setSimilarItems([]);
    setSimilarUnavailable(false);
  };
  const edited = <T>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setError("");
      setNoMatch(false);
      // New words start over: Acuan Mirip found or used for the old ones go.
      forgetSimilar();
      if (estimate?.similarIds?.length) setEstimateId(beforeSimilarId);
    };
  };
  const setQuantity = edited((value: string) => {
    setQuantityError("");
    setQuantityValue(value);
  });
  const run = async (useSimilar: boolean) => {
    if (!QUANTITY.test(quantity.trim())) {
      setQuantityError("Isi dengan angka, misalnya 10 atau 2.5");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const outcome = await commands.estimate({
        description: description.trim(),
        unit,
        quantity: quantity.trim(),
        ...(useSimilar ? { useSimilar } : {}),
      });
      setBeforeSimilarId(useSimilar ? (estimate?.id ?? "") : "");
      setEstimateId(outcome.estimate?.id ?? "");
      setSimilarItems(outcome.similarCandidates);
      setSimilarUnavailable(outcome.similarUnavailable);
      setNoMatch(!outcome.estimate && !outcome.similarCandidates.length);
    } catch (e) {
      if ((e as { code?: unknown }).code === "INSUFFICIENT_DATA") {
        setNoMatch(true);
        forgetSimilar();
      } else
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
    setBeforeSimilarId("");
    setNoMatch(false);
    forgetSimilar();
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
    calculate: () => run(false),
    reset,
    estimate,
    references,
    /** Acuan Mirip found for the words and not used yet. */
    similarCandidates,
    /** "Pakai acuan mirip": estimates again with the Acuan Mirip in the price. */
    applySimilar: () => run(true),
    similarUnavailable,
    noMatch,
    error,
  };
}

export type CalculatorModel = ReturnType<typeof useCalculator>;
