/** Normalize a mainland China mobile number for API calls. */
export function normalizePhone(raw: string): string | null {
  let phone = raw.trim().replace(/[\s-]/g, '')
  if (phone.startsWith('+86')) {
    phone = phone.slice(3)
  } else if (phone.startsWith('0086') && phone.length >= 14) {
    phone = phone.slice(4)
  } else if (phone.startsWith('86') && phone.length === 13) {
    phone = phone.slice(2)
  }
  if (/^1[3-9]\d{9}$/.test(phone)) return phone
  return null
}
