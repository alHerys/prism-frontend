import type { UploadPanelProps } from "./input-models";
import { UploadPanelView } from "./upload/UploadPanelView";
import { useUploadPanel } from "./upload/useUploadPanel";
export function UploadPanel(props: UploadPanelProps) {
  const model = useUploadPanel(props);
  return <UploadPanelView {...model} />;
}
