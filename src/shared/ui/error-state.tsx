import { Button } from "./button";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";

export function ErrorState({
  message,
  onRetry,
  onCancel,
}: {
  message: string;
  onRetry?: () => void;
  /** Gives up the work that failed ("Batalkan"). */
  onCancel?: () => void;
}) {
  return (
    <div className="error-state">
      <div role="alert">
        <WarningCircleIcon size={20} aria-hidden="true" />
        <p>{message}</p>
      </div>
      {onRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      {onCancel ? (
        <Button variant="quiet" onClick={onCancel}>
          Batalkan
        </Button>
      ) : null}
    </div>
  );
}
