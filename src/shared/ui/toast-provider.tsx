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

/** A toast's one button, such as "Lihat". */
export interface ToastAction {
  label: string;
  run: () => void;
  /** The Evaluator closed the toast without its button. */
  closed?: () => void;
}
/**
 * Shows one toast with a button. It stays until the Evaluator uses or closes it, so the button
 * is not lost to a timer. It takes the place of an earlier toast with a button, error or not. An
 * error that stays without a button is kept, unless this toast is an error too.
 */
const ActionToastContext = createContext<
  (message: string, action: ToastAction, error?: boolean) => void
>(() => {});

export const useActionToast = () => useContext(ActionToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { shouldNotify } = useWorkspacePreferences();
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
    stays?: boolean;
    action?: ToastAction;
  } | null>(null);
  useEffect(() => {
    if (!toast || toast.error || toast.action) return;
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
      <ActionToastContext.Provider
        value={(message, action, error = false) =>
          setToast((shown) =>
            shown?.stays && !error && !shown.action
              ? shown
              : { message, error, stays: error, action },
          )
        }
      >
        {children}
        {toast && (
          <div
            className={`toast ${toast.error ? "error" : ""}`}
            role={toast.error ? "alert" : "status"}
          >
            {toast.message}
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  setToast(null);
                  toast.action!.run();
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              aria-label="Tutup pemberitahuan"
              onClick={() => {
                setToast(null);
                toast.action?.closed?.();
              }}
            >
              <X size={17} />
            </button>
          </div>
        )}
      </ActionToastContext.Provider>
    </ToastContext.Provider>
  );
}
