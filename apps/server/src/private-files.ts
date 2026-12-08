const ownerOnly = 0o077

export function applyPrivateFilesRule(): void {
  process.umask(ownerOnly)
}
