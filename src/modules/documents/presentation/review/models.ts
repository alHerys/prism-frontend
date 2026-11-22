import type * as React from "react";
export interface ReviewFields {
  removalTarget: import("../../domain/models").DocumentRecord | undefined;
  removalFailure: string;
  requestRemoval: () => void;
  cancelRemoval: () => void;
  removeDocument: () => Promise<void>;
  id: string | undefined;
  state: import("../../application/queries").DocumentsData;
  d: import("../../domain/models").DocumentRecord | undefined;
  showSource: boolean;
  setShowSource: React.Dispatch<React.SetStateAction<boolean>>;
  ack: boolean;
  setAck: React.Dispatch<React.SetStateAction<boolean>>;
  busy: boolean;
  confirm: boolean;
  setConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  leave: boolean;
  setLeave: React.Dispatch<React.SetStateAction<boolean>>;
  focused: string;
  setFocused: React.Dispatch<React.SetStateAction<string>>;
  values: import("../../domain/models").A5Values | undefined;
  pairs: import("../../../price-deviation/domain/models").PricePair[];
  group: string;
  setGroup: React.Dispatch<React.SetStateAction<string>>;
  dirty: boolean;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  failure: string;
  blocker: import("react-router").Blocker;
  leavePage: () => void;
  p: import("../../../procurement/domain/models").Procurement;
  vendor: import("../../../procurement/domain/models").Vendor | undefined;
  source: import("../../application/ports").DocumentSource | undefined;
  back: () => void | Promise<void>;
  changeValue: (key: import("../../domain/models").A5Field, value: string) => void;
  changeCostComponents: (table: import("../../domain/models").CostComponents) => void;
  save: () => Promise<boolean>;
  confirmDocument: () => Promise<void>;
  editPair: (index: number, key: "oe" | "offer" | "matched", value: string | boolean) => void;
}

export interface ReviewModel {
  busy: boolean;
  documentContext: Pick<
    ReviewFields,
    "d" | "p" | "vendor" | "source" | "showSource" | "setShowSource"
  >;
  draft: Pick<
    ReviewFields,
    | "focused"
    | "setFocused"
    | "values"
    | "pairs"
    | "group"
    | "setGroup"
    | "dirty"
    | "setDirty"
    | "failure"
    | "changeValue"
    | "changeCostComponents"
    | "save"
    | "editPair"
  >;
  confirmation: Pick<ReviewFields, "ack" | "setAck" | "confirm" | "setConfirm" | "confirmDocument">;
  removal: Pick<
    ReviewFields,
    "removalTarget" | "removalFailure" | "requestRemoval" | "cancelRemoval" | "removeDocument"
  >;
  navigation: Pick<ReviewFields, "leave" | "setLeave" | "blocker" | "leavePage" | "back"> & {
    /** An upload not yet confirmed: leaving asks to keep it as a draft or discard it. */
    unconfirmed: boolean;
    upload: ReturnType<typeof import("../common/useUnconfirmedLeave").useUnconfirmedLeave>;
  };
}
