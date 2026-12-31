/** An error whose message is already written for the person using the app. */
export class Plain extends Error {}

export function explainError(e: unknown): string {
  if (e instanceof Plain) return e.message
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'You are offline. Nothing was changed. Try again when you are connected.'
  const x = (e ?? {}) as { code?: string; message?: string; status?: number }
  const text = x.message ?? ''
  if (/failed to fetch|networkerror|load failed|network request|failed to send a request/i.test(text)) return 'The connection dropped. Try again. Saving twice will not make a copy.'
  if (x.code === 'PGRST301' || x.code === 'PGRST303' || x.status === 401) return 'You have been signed out. Sign in again to carry on.'
  if (x.code === '23503') return 'That client was deleted, so this cannot be saved.'
  if (x.code === '23514' || x.code === '22001') return 'One of the values is too long or not allowed. Check the form and try again.'
  if (x.code === '42501') return 'This login is not allowed to do that.'
  return 'That did not work, and nothing was changed. Try again.'
}
