/** Exact browser error text, for example "NotAllowedError: Permission denied". */
export function exactError(error: unknown): string {
  if (error instanceof Error || (typeof DOMException !== 'undefined' && error instanceof DOMException)) {
    return error.message ? `${error.name}: ${error.message}` : error.name
  }
  if (typeof Event !== 'undefined' && error instanceof Event) return `${error.type} event`
  return String(error)
}
