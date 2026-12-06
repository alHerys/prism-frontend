export function downloadBytes(
  bytes: Uint8Array<ArrayBuffer>,
  filename: string,
  type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
