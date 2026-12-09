/** A code shown translated when the catalogue has it (`status.active`), else as sent. Codes are sent unchanged. */
export function codeLabel(t: (key: string) => string, prefix: string, code: string): string {
  const key = `${prefix}.${code}`
  const text = t(key)
  return text === key ? code : text
}
