export interface UploadPanelProps {
  procurementId: string;
  vendorId?: string;
  scope?: "vendor" | "procurement";
  embedded?: boolean;
  /** The OE Workspace of a Pengadaan without an OE; its Draft closes the OE upload. */
  oeWorkspace?: OeWorkspaceLink;
}

export interface OeWorkspaceLink {
  to: string;
  drafting: boolean;
  /** "Hapus draft" of the Draft, from the OE card. */
  discard?: () => Promise<void>;
}
