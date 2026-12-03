import type { ReactNode } from "react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { useActionToast, useToast } from "../../../../shared/ui/toast-provider";
import { OESheetChoice } from "../OESheetChoice";
import { createReadings } from "./readings";
import type { Reading, ReadingSlot, Readings } from "./readings";
import { sameSlot } from "./readings";

const ReadingsContext = createContext<Readings | undefined>(undefined);

/** The reading that Lihat in a notification asked for, in the state of the page it led to. */
function askedReading(state: unknown) {
  return state && typeof state === "object" && "openReading" in state
    ? state.openReading
    : undefined;
}

/**
 * Owns the OE and Rincian Penawaran readings of the signed-in pages, so a reading outlives the
 * card that started it. Mounted once above the routes; unmounting it (signing out) stops every
 * reading. It shows the table choice of the reading being opened, on whatever page is open.
 */
export function SpreadsheetReadingsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toast = useToast();
  const actionToast = useActionToast();
  // The store calls back after renders; it reads the latest page tools through this ref.
  const tools = useRef({ navigate, toast, actionToast });
  useEffect(() => {
    tools.current = { navigate, toast, actionToast };
  });
  const [readings] = useState(() => {
    // Readings told of since the Evaluator last used or closed the toast, in the order they ended.
    const announced = new Set<string>();
    /** One toast for every reading that ended and still waits: none is lost. */
    function announce(ended: Reading) {
      announced.add(ended.id);
      const waiting = [...announced].flatMap((id) => {
        const reading = store.getSnapshot().find((r) => r.id === id);
        if (reading?.status === "READY" || reading?.status === "FAILED") return [reading];
        announced.delete(id);
        return [];
      });
      const ready = waiting.filter((reading) => reading.status === "READY");
      const failed = waiting.filter((reading) => reading.status === "FAILED");
      const message = [
        ready.length === 1 && `${ready[0].name} siap direview.`,
        ready.length > 1 && `${ready.length} berkas siap direview.`,
        failed.length === 1 && `${failed[0].name}: ${failed[0].failure}`,
        failed.length > 1 && `${failed.length} berkas gagal dibaca.`,
      ]
        .filter(Boolean)
        .join(" ");
      const [first] = waiting;
      tools.current.actionToast(
        message,
        {
          label: "Lihat",
          // Lihat leads to the page the file was picked on, and opens the reading there; a page
          // with unsaved work asks first.
          run: () => {
            announced.clear();
            void tools.current.navigate(
              first.from,
              first.status === "READY" ? { state: { openReading: first.id } } : undefined,
            );
          },
          closed: () => announced.clear(),
        },
        failed.length > 0,
      );
    }
    const store = createReadings({
      ready: announce,
      failed: announce,
      published: (document, message) => {
        tools.current.toast(message);
        void tools.current.navigate(
          `/pengadaan/${encodeURIComponent(document.procurementId)}/review/${encodeURIComponent(document.id)}`,
        );
      },
    });
    return store;
  });
  useEffect(() => () => readings.close(), [readings]);
  const location = useLocation();
  // Each visit Lihat led to opens its reading once, not again on Back or Forward.
  const opened = useRef(new Set<string>());
  useEffect(() => {
    const asked = askedReading(location.state);
    if (typeof asked !== "string" || opened.current.has(location.key)) return;
    opened.current.add(location.key);
    readings.open(asked);
  }, [location, readings]);
  const choosing = useAllReadings(readings).find((reading) => reading.choosing);
  const unfinished = useUnfinished(readings).length > 0;
  useEffect(() => {
    if (!unfinished) return;
    // Closing or reloading the tab stops every reading: the browser asks first.
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [unfinished]);
  return (
    <ReadingsContext.Provider value={readings}>
      {children}
      {choosing?.prepared && (
        <OESheetChoice
          key={choosing.prepared.id}
          label={choosing.slot.kind === "OE" ? "OE" : "Penawaran"}
          choice={choosing.prepared}
          busy={choosing.publishing}
          onChoose={(sheetId) => readings.publish(choosing.id, sheetId)}
          onCancel={() => readings.cancel(choosing.id)}
        />
      )}
    </ReadingsContext.Provider>
  );
}

/** The readings of this tab; absent where no provider is mounted (the browser runtimes' tests). */
export const useReadings = () => useContext(ReadingsContext);

const NONE: readonly Reading[] = [];
const subscribeNone = () => () => undefined;
const getNone = () => NONE;
function useAllReadings(readings: Readings | undefined) {
  return useSyncExternalStore(
    readings?.subscribe ?? subscribeNone,
    readings?.getSnapshot ?? getNone,
  );
}

/** Readings that leaving PRISM would lose: being read, or read and not yet uploaded. */
function useUnfinished(readings: Readings | undefined) {
  const all = useAllReadings(readings);
  return useMemo(() => all.filter((reading) => reading.status !== "FAILED"), [all]);
}

/** The names of the files whose reading signing out would stop. */
export function useUnfinishedReadings() {
  return useUnfinished(useReadings()).map((reading) => reading.name);
}

/** Whether this tab reads, or holds, a file for the OE of `procurementId`: its card stays in view. */
export function useOwnerEstimateReading(procurementId: string) {
  return Boolean(useSlotReading({ kind: "OE", procurementId }));
}

/** The reading of one slot, if any. */
export function useSlotReading(slot: ReadingSlot) {
  const readings = useReadings();
  return useAllReadings(readings).find((reading) => sameSlot(reading.slot, slot));
}
