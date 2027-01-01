/** Answer of the service worker to "describe". The list is part of the worker file itself. */
export interface BuildInfo {
  cache: string
  version: string
  files: CachedFile[]
  totalBytes: number
  /** How the worker answered the last page load. Null if the worker restarted since then. */
  lastNavigation: 'cache' | 'network' | null
}

export interface CachedFile {
  url: string
  size: number
  sha256: string
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Reads every file back and compares its hash. One file at a time, to keep memory use low. */
export async function findBadFiles(
  cache: Pick<Cache, 'match'>,
  files: readonly CachedFile[],
): Promise<{ missing: CachedFile[]; damaged: CachedFile[] }> {
  const missing: CachedFile[] = []
  const damaged: CachedFile[] = []
  for (const file of files) {
    const hit = await cache.match(file.url, { ignoreVary: true })
    if (!hit) missing.push(file)
    else if ((await sha256Hex(await hit.arrayBuffer())) !== file.sha256) damaged.push(file)
  }
  return { missing, damaged }
}
