import type { ReactNode } from "react";

export function TableToolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar table-toolbar">{children}</div>;
}
