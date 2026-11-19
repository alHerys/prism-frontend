export interface FolderIntakeUseCases {
  /** Changes the link; an error or warning about the previous link disappears. */
  edit(procurementId: string, link: string): void;
  /**
   * Checks the current link. Does nothing without a link, while a check runs, or while a Drive
   * review batch of the Pengadaan is unfinished.
   */
  check(procurementId: string): Promise<void>;
  /**
   * "Periksa lagi": checks the linked folder for the files new or changed since the last
   * pengambilan. Does nothing without a linked folder, while a check runs, or while a Drive review
   * batch of the Pengadaan is unfinished.
   */
  recheck(procurementId: string): Promise<void>;
  /** Stops a running check; the link stays and no error shows. */
  cancel(procurementId: string): void;
  /**
   * "Ganti link": forgets the linked folder and empties the link field. The documents and review
   * batches taken from it stay. Does nothing while a check runs or files are taken.
   */
  changeLink(procurementId: string): void;
  /** "Tetap pakai": opens the preview of a folder another Pengadaan already uses. */
  keep(procurementId: string): void;
  /** Drops the check result: "Batal" on the warning, or closing the preview. */
  discard(procurementId: string): void;
  /**
   * "Ambil N berkas": keeps the files the preview takes, with the chosen OE, and returns the review
   * batch. Nothing changes when it fails; the preview stays open.
   */
  take(procurementId: string, oeFileId: string | null): Promise<string | undefined>;
}
