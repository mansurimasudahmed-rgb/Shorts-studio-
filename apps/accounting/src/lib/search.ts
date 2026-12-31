/** True when every word typed is somewhere in the fields, in any order. */
export function matches(query: string, ...fields: (string | undefined)[]): boolean {
  const text = fields.join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}
