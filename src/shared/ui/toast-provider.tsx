import { X } from "@phosphor-icons/react/dist/csr/X";
import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useState } from "react";
import { useWorkspacePreferences } from "./workspace-preferences";
import type { NotificationCategory } from "../kernel/workspace-preferences";

/**
 * Shows one toast. `stays`, for an error only, keeps it on screen when a success toast follows: a
 * failed reload is reported before the page announces the command it came after.
 */
const ToastContext = createContext<
  (message: string, error?: boolean, category?: NotificationCategory, stays?: boolean) => void
>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { shouldNotify } = useWorkspacePreferences();
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
    stays?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider
      value={(message, error = false, category, stays = false) => {
        if (error || !category || shouldNotify(category))
          setToast((shown) =>
            shown?.stays && !error ? shown : { message, error, stays: error && stays },
          );
      }}
    >
      {children}
      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.message}
          <button aria-label="Tutup pemberitahuan" onClick={() => setToast(null)}>
            <X size={17} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
