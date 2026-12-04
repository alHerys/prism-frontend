export interface BinarySource {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
  /** Bytes the PRISM server already keeps (a Folder Pengadaan file), so they need not be sent. */
  stored?: { driveFileId: string };
  /** Bytes PRISM wrote itself in its own OE layout (OE Workspace): read without the server. */
  ownLayout?: true;
}
/**
 * How a later step names a file the server keeps whole as a stored upload (data-contracts §23.5):
 * in place of its content.
 */
export interface StoredFile {
  id: string;
  sha256: string;
}
export type Delay = (milliseconds: number) => Promise<void>;
/** The workbook formats an OE or Rincian Penawaran may come in, as the server reads them. */
export const WORKBOOK_EXTENSIONS = [".xlsx", ".xlsm", ".xls"] as const;
