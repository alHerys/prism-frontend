export interface FolderIntakeUseCases {
  /** Changes the link; an error or warning about the previous link disappears. */
  edit(procurementId: string, link: string): void;
  /**
   * Lists the folder of the current link, so the Evaluator can choose the files to read. Does
   * nothing without a link, while a check runs, or while a Drive review batch of the Pengadaan is
   * unfinished.
   */
  check(procurementId: string): Promise<void>;
  /**
   * "Periksa lagi": lists the linked folder, marking what is new or changed since the last
   * pengambilan. Does nothing without a linked folder, while a check runs, or while a Drive review
   * batch of the Pengadaan is unfinished.
   */
  recheck(procurementId: string): Promise<void>;
  /** "Baca N berkas": reads only the chosen files of the listed folder, then shows the summary. */
  read(procurementId: string, fileIds: string[]): Promise<void>;
  /** Coba lagi on the summary: reads these files of the finished check again. */
  retry(procurementId: string, fileIds: string[]): Promise<void>;
  /** "Lihat hasil": the summary closes on the preview. */
  showResult(procurementId: string): void;
  /** Stops a running check or the choice; the link stays and no error shows. */
  cancel(procurementId: string): void;
  /**
   * "Ganti link": forgets the linked folder and empties the link field. The documents and review
   * batches taken from it stay. Does nothing while a check runs or files are taken.
   */
  changeLink(procurementId: string): void;
  /** "Tetap pakai": opens the choice of a folder another Pengadaan already uses. */
  keep(procurementId: string): void;
  /** Drops the check result: "Batal" on the warning, or closing the preview. */
  discard(procurementId: string): void;
  /**
   * "Ambil N berkas": keeps the files the preview takes, with the chosen OE, and returns the review
   * batch. Nothing changes when it fails; the preview stays open. A Pengadaan that has an OE keeps
   * it, and the folder's OE is not taken.
   */
  take(
    procurementId: string,
    oeFileId: string | null,
    procurementHasOE?: boolean,
  ): Promise<string | undefined>;
}
