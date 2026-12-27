/** Saves generated data as a file. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Safari still reads the blob after click() has returned.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
