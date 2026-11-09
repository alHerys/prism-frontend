import type * as React from "react";

export interface ProcurementDetailModel {
  id: string | undefined;
  setParams: import("react-router").SetURLSearchParams;
  evaluation: "hea" | "harga";
  arrivedAtEvaluation: boolean;
  p: import("../../modules/procurement/domain/models").Procurement | undefined;
  vendorOpen: boolean;
  setVendorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  vendorName: string;
  setVendorName: React.Dispatch<React.SetStateAction<string>>;
  docs: import("../../modules/documents/domain/models").DocumentRecord[];
  vendors: import("../../modules/procurement/domain/models").Vendor[];
  addVendor: (e: React.FormEvent<Element>) => Promise<void>;
  dateTime: (value: string) => string;
}
