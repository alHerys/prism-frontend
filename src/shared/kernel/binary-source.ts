export interface BinarySource {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
  /** Bytes the PRISM server already keeps (a Folder Pengadaan file), so they need not be sent. */
  stored?: { driveFileId: string };
}
export type Delay = (milliseconds: number) => Promise<void>;
